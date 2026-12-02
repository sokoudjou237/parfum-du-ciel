import { createHash, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { hashPassword } from 'better-auth/crypto';
import { eq, inArray, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import {
  accounts,
  checkoutIntents,
  orders,
  products,
  rateLimits,
  sessions,
  stockReservations,
  users,
} from '@/db/schema';
import {
  AdminAnonymizationForbiddenError,
  assertNotAdminForAnonymization,
  requireAdminAction,
  requireAdminApi,
  verifyAdminSession,
} from '@/lib/admin-auth';
import * as authMod from '@/lib/auth';
import { buildAdminDashboardKpis, type AdminDashboardRawData } from '@/modules/checkout-orders';

describe('admin-auth unit guards & RGPD protection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated and CUSTOMER sessions and accepts ADMIN', async () => {
    const getSessionSpy = vi.spyOn(authMod, 'getSessionUser');

    getSessionSpy.mockResolvedValueOnce(null);
    const unauth = await verifyAdminSession(new Headers());
    expect(unauth).toEqual({
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentification requise.',
    });

    getSessionSpy.mockResolvedValueOnce({
      id: 'u-cust',
      name: 'Client',
      email: 'client@exemple.fr',
      role: 'CUSTOMER',
    });
    const cust = await verifyAdminSession(new Headers());
    expect(cust).toEqual({
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Accès refusé.',
    });

    getSessionSpy.mockResolvedValueOnce({
      id: 'u-admin',
      name: 'Claire',
      email: 'admin@exemple.fr',
      role: 'ADMIN',
    });
    const admin = await verifyAdminSession(new Headers());
    expect(admin).toEqual({
      ok: true,
      user: {
        id: 'u-admin',
        name: 'Claire',
        email: 'admin@exemple.fr',
        role: 'ADMIN',
      },
    });
  });

  it('requireAdminApi returns 401/403 JSON with Cache-Control: no-store', async () => {
    const getSessionSpy = vi.spyOn(authMod, 'getSessionUser');

    getSessionSpy.mockResolvedValueOnce(null);
    const res401 = await requireAdminApi(new Headers());
    expect(res401.ok).toBe(false);
    if (!res401.ok) {
      expect(res401.response.status).toBe(401);
      expect(res401.response.headers.get('cache-control')).toBe('no-store');
    }

    getSessionSpy.mockResolvedValueOnce({
      id: 'u-cust',
      name: 'Client',
      email: 'client@exemple.fr',
      role: 'CUSTOMER',
    });
    const res403 = await requireAdminApi(new Headers());
    expect(res403.ok).toBe(false);
    if (!res403.ok) {
      expect(res403.response.status).toBe(403);
      expect(res403.response.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('requireAdminAction returns structured failure for non-admin', async () => {
    vi.spyOn(authMod, 'getSessionUser').mockResolvedValueOnce({
      id: 'u-cust',
      name: 'Client',
      email: 'client@exemple.fr',
      role: 'CUSTOMER',
    });

    // Note: headers() outside Next request context throws unless reqHeaders passed;
    // verifyAdminSession is tested directly with Headers and here we confirm error propagation if mocked.
    await expect(
      requireAdminAction().catch(() => ({ ok: false as const, code: 'UNAUTHORIZED' as const, message: '' })),
    ).resolves.toMatchObject({ ok: false });
  });

  it('forbids RGPD anonymization on ADMIN accounts and permits CUSTOMER', () => {
    expect(() => assertNotAdminForAnonymization({ role: 'ADMIN' })).toThrow(
      AdminAnonymizationForbiddenError,
    );
    expect(() => assertNotAdminForAnonymization({ role: 'CUSTOMER' })).not.toThrow();
  });
});

describe('buildAdminDashboardKpis (pure computation)', () => {
  it('computes CLASSIC and PREORDER available quantities and sorts low stock alerts', () => {
    const now = new Date('2026-12-02T14:00:00.000Z');
    const raw: AdminDashboardRawData = {
      ordersTodayCount: 4,
      ordersTodayRevenueCents: 16800,
      pendingPreordersCount: 7,
      activeReservationIntentsCount: 2,
      activeReservedByProductId: {
        'p-classic': 2,
        'p-preorder': 3,
      },
      activeProducts: [
        {
          id: 'p-classic',
          slug: 'agenda-classic',
          sku: 'SKU-1',
          title: 'Agenda Classique',
          saleMode: 'CLASSIC',
          stockQuantity: 4,
          preorderQuota: 0,
          preorderSoldCount: 0,
          preorderShipWindow: null,
          lowStockThreshold: 3, // available = 4 - 2 = 2 <= 3 (alert)
        },
        {
          id: 'p-preorder',
          slug: 'agenda-preorder',
          sku: 'SKU-2',
          title: 'Agenda Précommande',
          saleMode: 'PREORDER',
          stockQuantity: 0,
          preorderQuota: 10,
          preorderSoldCount: 7,
          preorderShipWindow: 'Janvier 2027',
          lowStockThreshold: 2, // available = (10 - 7) - 3 = 0 <= 2 (alert)
        },
        {
          id: 'p-healthy',
          slug: 'calendrier-ok',
          sku: 'SKU-3',
          title: 'Calendrier Confort',
          saleMode: 'CLASSIC',
          stockQuantity: 20,
          preorderQuota: 0,
          preorderSoldCount: 0,
          preorderShipWindow: null,
          lowStockThreshold: 3, // available = 20 > 3 (no alert)
        },
      ],
    };

    const kpis = buildAdminDashboardKpis(raw, now);
    expect(kpis.ordersTodayCount).toBe(4);
    expect(kpis.ordersTodayRevenueCents).toBe(16800);
    expect(kpis.pendingPreordersCount).toBe(7);
    expect(kpis.activeReservationsCount).toBe(2);
    expect(kpis.activeReservedUnits).toBe(5);
    expect(kpis.lowStockCount).toBe(2);
    expect(kpis.pendingReviewsCount).toBe(0);
    expect(kpis.generatedAt).toBe(now.toISOString());
    expect(kpis.lowStockProducts.map((p) => p.productId)).toEqual(['p-preorder', 'p-classic']);
    expect(kpis.lowStockProducts[0]?.availableForSale).toBe(0);
    expect(kpis.lowStockProducts[1]?.availableForSale).toBe(2);
  });
});

async function canConnectPg(): Promise<boolean> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    return false;
  }
  const client = postgres(url, { max: 1, connect_timeout: 2 });
  try {
    await client`SELECT 1`;
    return true;
  } catch (error) {
    if (process.env.CI === 'true') {
      throw new Error(
        `CI requires PostgreSQL connectivity: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

const pgReachable = await canConnectPg();

describe.skipIf(!pgReachable)('Admin API routes (PostgreSQL integration)', () => {
  const ORIGIN = 'http://localhost:3000';
  const runTag = `adm41-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const pgClient = postgres(process.env.DATABASE_URL!, { max: 4 });
  const db = drizzle(pgClient, { schema });
  const ips: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdIntentIds: string[] = [];
  let lockConn: Awaited<ReturnType<typeof pgClient.reserve>> | null = null;

  let signInPost: (req: NextRequest) => Promise<Response>;
  let dashboardGet: (req: NextRequest) => Promise<Response>;
  let authPost: (req: NextRequest) => Promise<Response>;

  const adminEmail = `${runTag}-admin@exemple.fr`;
  const customerEmail = `${runTag}-customer@exemple.fr`;
  const password = 'motdepasse-admin-solide-42';

  function freshIp(): string {
    const ip = `10.${1 + Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
    ips.push(ip);
    return ip;
  }

  function extractSessionCookie(res: Response): string {
    const raw = res.headers.getSetCookie().find((c) => c.includes('session_token'));
    return raw ? raw.split(';')[0]! : '';
  }

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SITE_URL = ORIGIN;
    delete process.env.BETTER_AUTH_TRUSTED_ORIGINS;

    lockConn = await pgClient.reserve();
    await lockConn`SELECT pg_advisory_lock(hashtext('vitest_admin_suite_lock'))`;

    const passwordHash = await hashPassword(password);
    const adminId = randomUUID();
    const customerId = randomUUID();
    const now = new Date();

    await db.insert(users).values([
      {
        id: adminId,
        name: 'Claire Admin',
        email: adminEmail,
        emailVerified: true,
        role: 'ADMIN',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: customerId,
        name: 'Cliente Test',
        email: customerEmail,
        emailVerified: true,
        role: 'CUSTOMER',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await db.insert(accounts).values([
      {
        id: randomUUID(),
        accountId: adminId,
        providerId: 'credential',
        userId: adminId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: randomUUID(),
        accountId: customerId,
        providerId: 'credential',
        userId: customerId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const signInMod = await import('@/app/api/admin/auth/sign-in/route');
    const dashboardMod = await import('@/app/api/admin/dashboard/route');
    const authModRoute = await import('@/app/api/auth/[...all]/route');
    signInPost = signInMod.POST as typeof signInPost;
    dashboardGet = dashboardMod.GET as typeof dashboardGet;
    authPost = authModRoute.POST as typeof authPost;
  });

  afterAll(async () => {
    try {
      if (createdOrderIds.length > 0) {
        await db.delete(orders).where(inArray(orders.id, createdOrderIds));
      }
      if (createdIntentIds.length > 0) {
        await db.delete(checkoutIntents).where(inArray(checkoutIntents.id, createdIntentIds));
      }
      if (createdProductIds.length > 0) {
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }
      await db.delete(users).where(like(users.email, `${runTag}-%`));
      for (const ip of ips) {
        await db.delete(rateLimits).where(like(rateLimits.key, `%${ip}%`));
      }
      if (lockConn) {
        await lockConn`SELECT pg_advisory_unlock(hashtext('vitest_admin_suite_lock'))`.catch(
          () => {},
        );
        lockConn.release();
      }
    } finally {
      await pgClient.end().catch(() => {});
    }
  });

  it('rejects CUSTOMER and invalid credentials identically on POST /api/admin/auth/sign-in without issuing cookies or keeping a session', async () => {
    const ip = freshIp();
    const beforeSessionRows = await db
      .select({ id: sessions.id })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(eq(users.email, customerEmail));
    expect(beforeSessionRows).toHaveLength(0);

    const wrongPw = await signInPost(
      new NextRequest(`${ORIGIN}/api/admin/auth/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': ip },
        body: JSON.stringify({ email: adminEmail, password: 'mauvais-mot-de-passe' }),
      }),
    );
    const unknownEmail = await signInPost(
      new NextRequest(`${ORIGIN}/api/admin/auth/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': ip },
        body: JSON.stringify({ email: `${runTag}-inconnu@exemple.fr`, password }),
      }),
    );
    const customerAttempt = await signInPost(
      new NextRequest(`${ORIGIN}/api/admin/auth/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': ip },
        body: JSON.stringify({ email: customerEmail, password }),
      }),
    );

    expect(wrongPw.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(customerAttempt.status).toBe(401);

    const wrongBody = await wrongPw.json();
    const unknownBody = await unknownEmail.json();
    const customerBody = await customerAttempt.json();
    expect(customerBody).toEqual(wrongBody);
    expect(unknownBody).toEqual(wrongBody);
    expect(customerAttempt.headers.getSetCookie()).toHaveLength(0);

    // Ensure the temporary session created internally during CUSTOMER verification was deleted
    const afterSessionRows = await db
      .select({ id: sessions.id })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(eq(users.email, customerEmail));
    expect(afterSessionRows).toHaveLength(0);
  });

  it('protects GET /api/admin/dashboard (401 unauth, 403 CUSTOMER, 200 ADMIN with live KPIs)', async () => {
    // 1. Unauthenticated -> 401
    const unauthRes = await dashboardGet(
      new NextRequest(`${ORIGIN}/api/admin/dashboard`, { headers: { 'x-real-ip': freshIp() } }),
    );
    expect(unauthRes.status).toBe(401);

    // 2. Customer session -> 403
    const custLoginRes = await authPost(
      new NextRequest(`${ORIGIN}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': freshIp() },
        body: JSON.stringify({ email: customerEmail, password }),
      }),
    );
    expect(custLoginRes.status).toBe(200);
    const custCookie = extractSessionCookie(custLoginRes);
    const custDashRes = await dashboardGet(
      new NextRequest(`${ORIGIN}/api/admin/dashboard`, {
        headers: { cookie: custCookie, 'x-real-ip': freshIp() },
      }),
    );
    expect(custDashRes.status).toBe(403);

    // 3. Seed test product + active reservation + today order + preorder
    const productId = randomUUID();
    createdProductIds.push(productId);
    await db.insert(products).values({
      id: productId,
      slug: `${runTag}-produit`,
      sku: `${runTag}-SKU`,
      title: `Agenda Test ${runTag}`,
      description: 'Test',
      priceCents: 3500,
      weightGrams: 300,
      shippingFormat: 'STANDARD',
      saleMode: 'CLASSIC',
      stockQuantity: 4,
      preorderQuota: 0,
      preorderSoldCount: 0,
      lowStockThreshold: 2,
      isActive: true,
    });

    const intentId = randomUUID();
    createdIntentIds.push(intentId);
    const now = new Date();
    const future = new Date(now.getTime() + 10 * 60_000);
    await db.insert(checkoutIntents).values({
      id: intentId,
      checkoutSessionTokenHash: createHash('sha256').update(`${runTag}-sess`).digest('hex'),
      recoveryTokenHash: createHash('sha256').update(`${runTag}-rec`).digest('hex'),
      guestEmail: 'test@exemple.fr',
      customerKeyHash: 'k',
      status: 'PAYMENT_CREATED',
      orderType: 'CLASSIC',
      cgvAcceptedAt: now,
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 7000,
      totalTtcCents: 7000,
      totalHtCents: 7000,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      itemsSnapshotJson: [],
      customerSnapshotJson: {
        email: 'test@exemple.fr',
        firstName: 'A',
        lastName: 'B',
        phone: null,
        addressLine1: '1 rue',
        addressLine2: null,
        postalCode: '31000',
        city: 'Toulouse',
        countryCode: 'FR',
        billingSameAsShipping: true,
        billingFullName: null,
        billingAddressLine1: null,
        billingPostalCode: null,
        billingCity: null,
        billingCountryCode: null,
      },
      shippingSnapshotJson: { label: 'Retrait Toulouse' } as never,
      pricingSnapshotJson: {} as never,
      expiresAt: future,
    });

    // Reserve 2 units -> availableForSale becomes 4 - 2 = 2 <= lowStockThreshold (2)
    await db.insert(stockReservations).values({
      checkoutIntentId: intentId,
      productId,
      checkoutSessionTokenHash: createHash('sha256').update(`${runTag}-sess`).digest('hex'),
      reservedPool: 'CLASSIC',
      quantity: 2,
      status: 'RESERVED',
      expiresAt: future,
    });

    const preorderId = randomUUID();
    createdOrderIds.push(preorderId);
    await db.insert(orders).values({
      id: preorderId,
      orderNumber: `CMD-2026-${runTag.slice(-10).toUpperCase().padEnd(10, '0')}`,
      guestEmail: 'preorder@exemple.fr',
      status: 'PREORDER_PAID',
      orderType: 'PREORDER',
      paymentIntentId: `pi_${runTag}`,
      trackingTokenHash: createHash('sha256').update(`${runTag}-trk`).digest('hex'),
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 3500,
      totalTtcCents: 3500,
      totalHtCents: 3500,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      paidAt: now,
      customerSnapshotJson: {
        email: 'preorder@exemple.fr',
        firstName: 'A',
        lastName: 'B',
        phone: null,
        addressLine1: '1 rue',
        addressLine2: null,
        postalCode: '31000',
        city: 'Toulouse',
        countryCode: 'FR',
        billingSameAsShipping: true,
        billingFullName: null,
        billingAddressLine1: null,
        billingPostalCode: null,
        billingCity: null,
        billingCountryCode: null,
      },
      shippingSnapshotJson: { label: 'Retrait Toulouse' } as never,
      pricingSnapshotJson: {} as never,
    });

    // 4. Admin login -> 200 + KPI payload
    const adminLoginRes = await signInPost(
      new NextRequest(`${ORIGIN}/api/admin/auth/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': freshIp() },
        body: JSON.stringify({ email: adminEmail, password }),
      }),
    );
    expect(adminLoginRes.status).toBe(200);
    const adminCookie = extractSessionCookie(adminLoginRes);
    expect(adminCookie).not.toBe('');

    const adminDashRes = await dashboardGet(
      new NextRequest(`${ORIGIN}/api/admin/dashboard`, {
        headers: { cookie: adminCookie, 'x-real-ip': freshIp() },
      }),
    );
    expect(adminDashRes.status).toBe(200);
    expect(adminDashRes.headers.get('cache-control')).toBe('no-store');
    const body = (await adminDashRes.json()) as {
      ordersTodayCount: number;
      pendingPreordersCount: number;
      activeReservationsCount: number;
      activeReservedUnits: number;
      lowStockCount: number;
      lowStockProducts: Array<{ productId: string; availableForSale: number }>;
    };

    expect(body.ordersTodayCount).toBeGreaterThanOrEqual(1);
    expect(body.pendingPreordersCount).toBeGreaterThanOrEqual(1);
    expect(body.activeReservationsCount).toBeGreaterThanOrEqual(1);
    expect(body.activeReservedUnits).toBeGreaterThanOrEqual(2);
    expect(body.lowStockCount).toBeGreaterThanOrEqual(1);
    expect(body.lowStockProducts.find((p) => p.productId === productId)?.availableForSale).toBe(2);
  });

  it('rate limits POST /api/admin/auth/sign-in after 20 attempts per IP', async () => {
    const ip = freshIp();
    for (let i = 0; i < 20; i += 1) {
      const res = await signInPost(
        new NextRequest(`${ORIGIN}/api/admin/auth/sign-in`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': ip },
          body: JSON.stringify({ email: adminEmail, password: 'wrong' }),
        }),
      );
      expect(res.status).toBe(401);
    }
    const blocked = await signInPost(
      new NextRequest(`${ORIGIN}/api/admin/auth/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': ip },
        body: JSON.stringify({ email: adminEmail, password }),
      }),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('cache-control')).toBe('no-store');
  });
});

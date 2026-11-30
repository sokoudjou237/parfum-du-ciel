import { randomUUID } from 'node:crypto';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import {
  checkoutIntents,
  orders,
  products,
  shippingRates,
  shippingZones,
  users,
  webhookEvents,
} from '@/db/schema';
import { HistoriqueCommandes } from '@/components/account/historique-commandes';
import { createPgCheckoutRepository, createPgRateLimitStore } from '@/infra/db';
import {
  createCheckoutOrdersModule,
  sha256Hex,
  type AccountOrderSummary,
} from '@/modules/checkout-orders';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';
import type { PaymentProvider, VerifiedWebhookEvent } from '@/ports';

const authMock = vi.hoisted(() => ({ getSessionUser: vi.fn() }));
const navMock = vi.hoisted(() => ({
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
}));
const initiatePayment = vi.hoisted(() => vi.fn());
const listOrdersForUser = vi.hoisted(() => vi.fn(async () => []));

vi.mock('@/lib/auth', () => authMock);
vi.mock('next/navigation', () => navMock);
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/container', () => ({
  getContainer: () => ({
    checkoutOrders: { initiatePayment, listOrdersForUser },
  }),
}));

describe('HistoriqueCommandes', () => {
  const base: AccountOrderSummary = {
    orderNumber: 'CMD-2026-ABCDEFGHJK',
    status: 'PAID',
    statusLabel: 'Confirmée',
    isPreorder: false,
    totalTtcCents: 4200,
    paidAt: '2026-06-01T10:00:00.000Z',
    receiptUrl: 'https://pay.stripe.com/receipts/x',
  };

  it('distinguishes preorders from classic orders and shows the receipt link when known', () => {
    const html = renderToStaticMarkup(
      HistoriqueCommandes({
        orders: [
          base,
          {
            ...base,
            orderNumber: 'CMD-2026-PREORDER01',
            status: 'PREORDER_PAID',
            statusLabel: "En attente d'arrivage",
            isPreorder: true,
            receiptUrl: null,
          },
        ],
      }),
    );
    expect(html).toContain('data-order-kind="classic"');
    expect(html).toContain('data-order-kind="preorder"');
    expect(html).toContain('Précommande');
    expect(html).toContain('Commande classique');
    expect(html).toContain('Confirmée');
    expect(html).toContain('En attente d&#x27;arrivage');
    expect(html.match(/pay\.stripe\.com/g)).toHaveLength(1);
  });

  it('renders a calm empty state', () => {
    expect(renderToStaticMarkup(HistoriqueCommandes({ orders: [] }))).toContain('data-account="empty"');
  });
});

describe('/compte and /connexion guards', () => {
  beforeEach(() => {
    authMock.getSessionUser.mockReset();
    navMock.redirect.mockClear();
    listOrdersForUser.mockClear();
  });

  it('redirects /compte to /connexion without a valid session and lists nothing', async () => {
    authMock.getSessionUser.mockResolvedValue(null);
    const { default: ComptePage } = await import('@/app/(storefront)/compte/page');
    await expect(ComptePage()).rejects.toThrow('NEXT_REDIRECT:/connexion');
    expect(listOrdersForUser).not.toHaveBeenCalled();
  });

  it('lists orders by the session user id only', async () => {
    authMock.getSessionUser.mockResolvedValue({
      id: 'user-1',
      name: 'Claire',
      email: 'claire@exemple.fr',
      role: 'CUSTOMER',
    });
    const { default: ComptePage } = await import('@/app/(storefront)/compte/page');
    await ComptePage();
    expect(listOrdersForUser).toHaveBeenCalledExactlyOnceWith('user-1');
  });

  it('redirects /connexion to /compte when already signed in', async () => {
    authMock.getSessionUser.mockResolvedValue({
      id: 'user-1',
      name: 'Claire',
      email: 'claire@exemple.fr',
      role: 'CUSTOMER',
    });
    const { default: ConnexionPage } = await import('@/app/(storefront)/connexion/page');
    await expect(ConnexionPage()).rejects.toThrow('NEXT_REDIRECT:/compte');
  });
});

describe('POST /api/checkout/initiate-payment session binding', () => {
  beforeEach(() => {
    authMock.getSessionUser.mockReset();
    initiatePayment.mockReset();
    initiatePayment.mockResolvedValue({
      ok: false,
      code: 'VALIDATION_ERROR',
      reason: 'VALIDATION_ERROR',
      message: 'x',
    });
  });

  function request(): NextRequest {
    return new NextRequest('http://localhost/api/checkout/initiate-payment', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
  }

  it('passes the session user id and stays usable for guests', async () => {
    const { POST } = await import('@/app/api/checkout/initiate-payment/route');
    authMock.getSessionUser.mockResolvedValueOnce({
      id: 'user-9',
      name: 'N',
      email: 'n@exemple.fr',
      role: 'CUSTOMER',
    });
    await POST(request());
    expect(initiatePayment.mock.calls[0]![1]).toMatchObject({ userId: 'user-9' });

    authMock.getSessionUser.mockResolvedValueOnce(null);
    await POST(request());
    expect(initiatePayment.mock.calls[1]![1]).toMatchObject({ userId: null });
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

describe.skipIf(!pgReachable)('account history isolation (PostgreSQL integration)', () => {
  const runTag = `acc34-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const pgClient = postgres(process.env.DATABASE_URL!, { max: 4 });
  const db = drizzle(pgClient, { schema });
  const userIds: string[] = [];
  const productIds: string[] = [];
  const sessionHashes: string[] = [];
  const eventIds: string[] = [];
  const orderIds: string[] = [];
  const events = new Map<string, VerifiedWebhookEvent>();
  const createIntent = vi.fn(async () => ({
    paymentIntentId: `pi_${randomUUID()}`,
    clientSecret: 'secret_test',
    status: 'requires_payment_method' as const,
  }));
  const provider: PaymentProvider = {
    createIntent,
    cancelIntent: vi.fn(),
    refundIntent: vi.fn(async () => ({ refundId: 're_test' })),
    getReceiptUrl: vi.fn(async () => null),
    async verifyWebhook(rawBody, signature) {
      const event = events.get(rawBody);
      if (!event || signature !== 'valid-sig') {
        throw new Error('invalid signature');
      }
      return event;
    },
  };
  const mod = createCheckoutOrdersModule({
    repository: createPgCheckoutRepository(),
    getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    getHmacSecret: () => 'pg-test-hmac-secret',
    rateLimitStore: createPgRateLimitStore(),
    paymentProvider: provider,
  });

  afterAll(async () => {
    try {
      if (eventIds.length > 0) {
        await db.delete(webhookEvents).where(inArray(webhookEvents.eventId, eventIds));
      }
      if (orderIds.length > 0) {
        await db.delete(orders).where(inArray(orders.id, orderIds));
      }
      if (sessionHashes.length > 0) {
        const intents = await db
          .select({ id: checkoutIntents.id })
          .from(checkoutIntents)
          .where(inArray(checkoutIntents.checkoutSessionTokenHash, sessionHashes));
        const ids = intents.map((i) => i.id);
        if (ids.length > 0) {
          await db.delete(orders).where(inArray(orders.checkoutIntentId, ids));
        }
        await db
          .delete(checkoutIntents)
          .where(inArray(checkoutIntents.checkoutSessionTokenHash, sessionHashes));
      }
      if (productIds.length > 0) {
        await db.delete(products).where(inArray(products.id, productIds));
      }
      if (userIds.length > 0) {
        await db.delete(users).where(inArray(users.id, userIds));
      }
    } finally {
      await pgClient.end().catch(() => {});
    }
  });

  async function createUser(label: string, address: string) {
    const id = randomUUID();
    await db.insert(users).values({ id, name: label, email: address });
    userIds.push(id);
    return id;
  }

  async function insertOrder(
    userId: string | null,
    email: string,
    status: 'PAID' | 'PREORDER_PAID',
    receiptUrl: string | null,
    paidAt: Date,
  ) {
    const id = randomUUID();
    const suffix = id.replace(/-/g, '').slice(0, 10).toUpperCase().replace(/[ILOU]/g, 'X');
    await db.insert(orders).values({
      id,
      orderNumber: `CMD-2026-${suffix}`,
      userId,
      guestEmail: email,
      status,
      orderType: status === 'PREORDER_PAID' ? 'PREORDER' : 'CLASSIC',
      paymentIntentId: `pi_${id}`,
      trackingTokenHash: sha256Hex(id),
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 4200,
      totalTtcCents: 4200,
      totalHtCents: 4200,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      receiptUrl,
      paidAt,
      customerSnapshotJson: {
        email,
        firstName: 'A',
        lastName: 'B',
        phone: null,
        addressLine1: '1 rue X',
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
      shippingSnapshotJson: { label: 'Retrait' } as never,
      pricingSnapshotJson: {} as never,
    });
    orderIds.push(id);
    return `CMD-2026-${suffix}`;
  }

  it('lists only the orders whose user_id matches, never guest orders sharing the email', async () => {
    const shared = `${runTag}-shared@exemple.fr`;
    const userA = await createUser('A', shared);
    const userB = await createUser('B', `${runTag}-b@exemple.fr`);

    const classic = await insertOrder(userA, shared, 'PAID', 'https://pay.stripe.com/receipts/a', new Date('2026-05-01T10:00:00Z'));
    const preorder = await insertOrder(userA, shared, 'PREORDER_PAID', null, new Date('2026-06-01T10:00:00Z'));
    const guestSameEmail = await insertOrder(null, shared, 'PAID', null, new Date('2026-06-02T10:00:00Z'));
    const otherUser = await insertOrder(userB, `${runTag}-b@exemple.fr`, 'PAID', null, new Date('2026-06-03T10:00:00Z'));

    const listA = await mod.listOrdersForUser(userA);
    expect(listA.map((o) => o.orderNumber)).toEqual([preorder, classic]);
    expect(listA.map((o) => o.orderNumber)).not.toContain(guestSameEmail);
    expect(listA.map((o) => o.orderNumber)).not.toContain(otherUser);
    expect(listA[0]).toMatchObject({
      isPreorder: true,
      statusLabel: "En attente d'arrivage",
      receiptUrl: null,
    });
    expect(listA[1]).toMatchObject({
      isPreorder: false,
      statusLabel: 'Confirmée',
      receiptUrl: 'https://pay.stripe.com/receipts/a',
    });

    expect((await mod.listOrdersForUser(userB)).map((o) => o.orderNumber)).toEqual([otherUser]);
    expect(await mod.listOrdersForUser('not-a-uuid')).toEqual([]);
    expect(await mod.listOrdersForUser(randomUUID())).toEqual([]);
  });

  it('attaches orders.user_id from the intent after the webhook, and nulls it when the user is deleted', async () => {
    const userId = await createUser('C', `${runTag}-c@exemple.fr`);
    const productId = randomUUID();
    await db.insert(products).values({
      id: productId,
      slug: `${runTag}-p`,
      sku: `SKU-${runTag}`,
      title: 'Bougie test',
      description: 'Test',
      priceCents: 2500,
      weightGrams: 300,
      shippingFormat: 'STANDARD',
      saleMode: 'CLASSIC',
      stockQuantity: 5,
      preorderQuota: 0,
      preorderSoldCount: 0,
      isActive: true,
    });
    productIds.push(productId);
    const [zone] = await db
      .select({ id: shippingZones.id })
      .from(shippingZones)
      .where(eq(shippingZones.code, 'LOCAL_TOULOUSE'))
      .limit(1);
    const [rate] = await db
      .select({ id: shippingRates.id })
      .from(shippingRates)
      .where(eq(shippingRates.zoneId, zone!.id))
      .limit(1);

    const token = `${runTag}-${randomUUID()}-session`;
    sessionHashes.push(sha256Hex(token));
    const initiated = await mod.initiatePayment(
      {
        items: [{ productId, quantity: 1 }],
        expectedTotalTtcCents: 2500,
        cgvAccepted: true,
        customer: {
          email: `${runTag}-c@exemple.fr`,
          firstName: 'Claire',
          lastName: 'Dupont',
          addressLine1: '10 rue de Metz',
          postalCode: '31000',
          city: 'Toulouse',
          countryCode: 'FR',
        },
        shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rate!.id },
      },
      { clientIpKey: `acc34-${runTag}`, checkoutSessionToken: token, userId },
    );
    if (!initiated.ok) {
      throw new Error(`initiate failed: ${initiated.reason}`);
    }
    const intentId = initiated.data.checkoutIntentId;
    const [intent] = await db.select().from(checkoutIntents).where(eq(checkoutIntents.id, intentId));
    expect(intent!.userId).toBe(userId);
    const piId = intent!.paymentIntentId!;
    expect(piId).toMatch(/^pi_/);
    const eventId = `evt_${randomUUID()}`;
    eventIds.push(eventId);
    events.set('acc-ok', {
      eventId,
      type: 'payment_intent.succeeded',
      paymentIntentId: piId,
      payload: { amount_received: 2500, currency: 'eur' },
    });
    expect(await mod.handleStripeWebhook('acc-ok', 'valid-sig')).toMatchObject({
      ok: true,
      outcome: 'ORDER_CREATED',
    });

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.checkoutIntentId, intentId));
    expect(order!.userId).toBe(userId);
    expect((await mod.listOrdersForUser(userId)).map((o) => o.orderNumber)).toEqual([
      order!.orderNumber,
    ]);

    await db.delete(users).where(eq(users.id, userId));
    const [after] = await db.select().from(orders).where(eq(orders.id, order!.id));
    expect(after!.userId).toBeNull();
  });
});

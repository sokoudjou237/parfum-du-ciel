import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import {
  checkoutIntents,
  paymentIncidents,
  products,
  promotionRedemptions,
  rateLimits,
  shippingRates,
  shippingZones,
  stockReservations,
} from '@/db/schema';
import { createPgCheckoutRepository } from '@/infra/db';
import {
  CRON_EXPIRATION_BATCH_SIZE,
  CRON_EXPIRATION_MAX_BATCHES,
  createCheckoutOrdersModule,
  sha256Hex,
} from '@/modules/checkout-orders';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';
import type { PaymentProvider } from '@/ports';

const CUSTOMER = {
  email: 'claire@exemple.fr',
  firstName: 'Claire',
  lastName: 'Dupont',
  addressLine1: '10 rue de Metz',
  postalCode: '31000',
  city: 'Toulouse',
  countryCode: 'FR',
};

function fakeProvider(): PaymentProvider {
  return {
    createIntent: vi.fn(),
    cancelIntent: vi.fn(async () => {}),
    refundIntent: vi.fn(async () => ({ refundId: 're_cron' })),
    getReceiptUrl: vi.fn(async () => null),
    verifyWebhook: vi.fn(),
  };
}

describe('runExpirationCron (mocked repository)', () => {
  it('returns INTERNAL_ERROR when not configured', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const mod = createCheckoutOrdersModule({
      repository: { withTransaction: vi.fn(), releaseDraftBySessionTokenHash: vi.fn() },
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      paymentProvider: fakeProvider(),
    });
    expect(await mod.runExpirationCron()).toEqual({ ok: false, code: 'INTERNAL_ERROR' });
  });

  it('skips without any write when the lock is not acquired', async () => {
    const expire = vi.fn();
    const mod = createCheckoutOrdersModule({
      repository: {
        withTransaction: vi.fn(),
        releaseDraftBySessionTokenHash: vi.fn(),
        runWithCronLock: async () => ({ acquired: false }),
        expireDueCheckoutIntents: expire,
        purgeEphemeralData: vi.fn(),
        listOpenRefundIncidents: vi.fn(),
      },
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      paymentProvider: fakeProvider(),
    });
    expect(await mod.runExpirationCron()).toEqual({ ok: true, skipped: true });
    expect(expire).not.toHaveBeenCalled();
  });
});

describe('runExpirationCron batch loop (mocked repository)', () => {
  function build(
    expire: () => Promise<Array<{ id: string; paymentIntentId: string | null }>>,
    provider = fakeProvider()) {
    const mod = createCheckoutOrdersModule({
      repository: {
        withTransaction: vi.fn(),
        releaseDraftBySessionTokenHash: vi.fn(),
        runWithCronLock: async (fn) => ({ acquired: true, value: await fn() }),
        expireDueCheckoutIntents: expire,
        purgeEphemeralData: vi.fn(async () => ({ purgedRateLimits: 0, purgedIntents: 0 })),
        listOpenRefundIncidents: vi.fn(async () => []),
      },
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      paymentProvider: provider,
    });
    return { mod, provider };
  }
  const batch = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `i${i}`, paymentIntentId: `pi_${i}` }));

  it('runs another batch after a full one and stops on a partial one', async () => {
    const expire = vi
      .fn()
      .mockResolvedValueOnce(batch(CRON_EXPIRATION_BATCH_SIZE))
      .mockResolvedValueOnce(batch(3));
    const { mod } = build(expire);
    const res = await mod.runExpirationCron();
    expect(expire).toHaveBeenCalledTimes(2);
    expect(res).toMatchObject({ ok: true, expiredIntents: CRON_EXPIRATION_BATCH_SIZE + 3 });
  });

  it('caps the loop at CRON_EXPIRATION_MAX_BATCHES', async () => {
    const expire = vi.fn(async () => batch(CRON_EXPIRATION_BATCH_SIZE));
    const { mod } = build(expire);
    await mod.runExpirationCron();
    expect(expire).toHaveBeenCalledTimes(CRON_EXPIRATION_MAX_BATCHES);
  });

  it('skips cancelIntent when paymentIntentId is null', async () => {
    const expire = vi
      .fn()
      .mockResolvedValueOnce([
        { id: 'a', paymentIntentId: null },
        { id: 'b', paymentIntentId: 'pi_b' },
      ]);
    const { mod, provider } = build(expire);
    await mod.runExpirationCron();
    expect(provider.cancelIntent).toHaveBeenCalledTimes(1);
    expect(provider.cancelIntent).toHaveBeenCalledWith('pi_b');
  });
});

async function canConnectPg(): Promise<boolean> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    if (process.env.CI === 'true') {
      throw new Error('CI requires DATABASE_URL for PostgreSQL tests');
    }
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

describe.skipIf(!pgReachable)('checkout cron PostgreSQL integration', () => {
  const runTag = `cr25-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const productIds: string[] = [];
  const sessionHashes: string[] = [];
  const incidentIds: string[] = [];
  const rateKeys: string[] = [];
  const pgClient = postgres(process.env.DATABASE_URL!, { max: 8 });
  const db = drizzle(pgClient, { schema });
  const provider = fakeProvider();
  const cancelSpy = provider.cancelIntent as ReturnType<typeof vi.fn>;
  const refundSpy = provider.refundIntent as ReturnType<typeof vi.fn>;
  const mod = createCheckoutOrdersModule({
    repository: createPgCheckoutRepository(),
    getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    getHmacSecret: () => 'pg-test-hmac-secret',
    paymentProvider: provider,
  });

  beforeEach(() => {
    cancelSpy.mockClear();
    refundSpy.mockClear();
  });

  afterAll(async () => {
    try {
      if (incidentIds.length > 0) {
        await db.delete(paymentIncidents).where(inArray(paymentIncidents.id, incidentIds));
      }
      if (rateKeys.length > 0) {
        await db.delete(rateLimits).where(inArray(rateLimits.key, rateKeys));
      }
      if (sessionHashes.length > 0) {
        await db
          .delete(checkoutIntents)
          .where(inArray(checkoutIntents.checkoutSessionTokenHash, sessionHashes));
      }
      if (productIds.length > 0) {
        await db.delete(products).where(inArray(products.id, productIds));
      }
    } finally {
      await pgClient.end().catch(() => {});
    }
  });

  async function rateId(): Promise<string> {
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
    return rate!.id;
  }

  async function product(stock = 5) {
    const id = randomUUID();
    const [row] = await db
      .insert(products)
      .values({
        id,
        slug: `${runTag}-${id.slice(0, 8)}`,
        sku: `SKU-${runTag}-${id.slice(0, 8)}`,
        title: `Test ${id.slice(0, 6)}`,
        description: 'Test product',
        priceCents: 2500,
        weightGrams: 300,
        shippingFormat: 'STANDARD',
        saleMode: 'CLASSIC',
        stockQuantity: stock,
        preorderQuota: 0,
        preorderSoldCount: 0,
        isActive: true,
      })
      .returning();
    productIds.push(row!.id);
    return row!;
  }

  /** Reserves 1 unit and attaches a payment intent; optionally back-dates it. */
  async function prepare(opts: { expired: boolean }) {
    const p = await product();
    const token = `${runTag}-${randomUUID()}-session`;
    sessionHashes.push(sha256Hex(token));
    const reserved = await mod.reserveCheckoutIntent({
      checkoutSessionToken: token,
      items: [{ productId: p.id, quantity: 1 }],
      expectedTotalTtcCents: 2500,
      cgvAccepted: true,
      customer: CUSTOMER,
      shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: await rateId() },
    });
    if (!reserved.ok) throw new Error(`reserve failed: ${reserved.reason}`);
    const intentId = reserved.data.checkoutIntentId;
    const piId = `pi_${randomUUID()}`;
    await createPgCheckoutRepository().attachPaymentIntent!({
      checkoutIntentId: intentId,
      paymentIntentId: piId,
      now: new Date(),
    });
    if (opts.expired) {
      await db
        .update(checkoutIntents)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(checkoutIntents.id, intentId));
    }
    return { intentId, piId, productId: p.id };
  }

  async function intentStatus(id: string) {
    const [row] = await db.select().from(checkoutIntents).where(eq(checkoutIntents.id, id));
    return row;
  }

  it('expires due intents once, frees reservations without touching stock, cancels outside tx', async () => {
    const a = await prepare({ expired: true });
    const b = await prepare({ expired: true });
    const c = await prepare({ expired: true });
    const live = await prepare({ expired: false });

    const [r1, r2] = await Promise.all([mod.runExpirationCron(), mod.runExpirationCron()]);
    const results = [r1, r2];
    // One processes, the other either skipped (lock held) or ran after with nothing left.
    expect(results.every((r) => r.ok)).toBe(true);
    const processed = results.filter((r) => r.ok && !r.skipped);
    expect(processed.reduce((n, r) => n + (r.ok && !r.skipped ? r.expiredIntents : 0), 0))
      .toBeGreaterThanOrEqual(3);

    for (const x of [a, b, c]) {
      expect((await intentStatus(x.intentId))!.status).toBe('EXPIRED');
      const res = await db
        .select()
        .from(stockReservations)
        .where(eq(stockReservations.checkoutIntentId, x.intentId));
      expect(res.length).toBeGreaterThan(0);
      expect(res.every((r) => r.status === 'EXPIRED')).toBe(true);
      const promos = await db
        .select()
        .from(promotionRedemptions)
        .where(eq(promotionRedemptions.checkoutIntentId, x.intentId));
      expect(promos.every((r) => r.status === 'EXPIRED')).toBe(true);
      const [p] = await db.select().from(products).where(eq(products.id, x.productId));
      expect(p!.stockQuantity).toBe(5);
      expect(cancelSpy.mock.calls.filter((call) => call[0] === x.piId)).toHaveLength(1);
    }
    expect((await intentStatus(live.intentId))!.status).toBe('PAYMENT_CREATED');
    expect(cancelSpy.mock.calls.some((call) => call[0] === live.piId)).toBe(false);
  });

  it('keeps the expiration when cancelIntent fails and counts the failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = await prepare({ expired: true });
    cancelSpy.mockImplementation(async (id: string) => {
      if (id === a.piId) throw new Error('network');
    });
    const res = await mod.runExpirationCron();
    cancelSpy.mockImplementation(async () => {});
    expect(res).toMatchObject({ ok: true, skipped: false });
    expect(res.ok && !res.skipped && res.cancelFailures).toBeGreaterThanOrEqual(1);
    expect((await intentStatus(a.intentId))!.status).toBe('EXPIRED');
  });

  it('skips with no write while another session holds the advisory lock', async () => {
    const a = await prepare({ expired: true });
    const holder = await pgClient.reserve();
    try {
      await holder`SELECT pg_advisory_lock(hashtext('cron_expire_reservations'))`;
      expect(await mod.runExpirationCron()).toEqual({ ok: true, skipped: true });
      expect((await intentStatus(a.intentId))!.status).toBe('PAYMENT_CREATED');
    } finally {
      await holder`SELECT pg_advisory_unlock(hashtext('cron_expire_reservations'))`;
      holder.release();
    }
    await mod.runExpirationCron();
    expect((await intentStatus(a.intentId))!.status).toBe('EXPIRED');
  });

  it('purges expired rate limits and old ephemeral intents, never CONFIRMED ones', async () => {
    const oldKey = `${runTag}-old`;
    const freshKey = `${runTag}-fresh`;
    rateKeys.push(oldKey, freshKey);
    await db.insert(rateLimits).values([
      { key: oldKey, expiresAt: new Date(Date.now() - 1000) },
      { key: freshKey, expiresAt: new Date(Date.now() + 3_600_000) },
    ]);
    const expired = await prepare({ expired: true });
    const confirmed = await prepare({ expired: false });
    const longAgo = new Date(Date.now() - 31 * 24 * 3_600_000);
    await db
      .update(checkoutIntents)
      .set({ status: 'EXPIRED', createdAt: longAgo })
      .where(eq(checkoutIntents.id, expired.intentId));
    await db
      .update(checkoutIntents)
      .set({ status: 'CONFIRMED', createdAt: longAgo })
      .where(eq(checkoutIntents.id, confirmed.intentId));

    const res = await mod.runExpirationCron();
    expect(res.ok && !res.skipped && res.purgedRateLimits).toBeGreaterThanOrEqual(1);
    expect(res.ok && !res.skipped && res.purgedIntents).toBeGreaterThanOrEqual(1);

    expect(await intentStatus(expired.intentId)).toBeUndefined();
    expect((await intentStatus(confirmed.intentId))!.status).toBe('CONFIRMED');
    const left = await db.select().from(rateLimits).where(inArray(rateLimits.key, [oldKey, freshKey]));
    expect(left.map((r) => r.key)).toEqual([freshKey]);
    const orphan = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.checkoutIntentId, expired.intentId));
    expect(orphan).toHaveLength(0);
  });

  it('retries open refund incidents with the original idempotency key', async () => {
    const old = new Date(Date.now() - 10 * 60_000);
    const mk = async (kind: string, age: Date, key: string) => {
      const [row] = await db
        .insert(paymentIncidents)
        .values({
          kind,
          paymentIntentId: `pi_${randomUUID()}`,
          status: 'OPEN',
          details: { amountCents: 4200, idempotencyKey: key },
          createdAt: age,
        })
        .returning();
      incidentIds.push(row!.id);
      return row!;
    };
    const failed = await mk('REFUND_FAILED', old, `refund-${runTag}-a`);
    const pending = await mk('REFUND_PENDING', old, `refund-${runTag}-b`);
    const recent = await mk('REFUND_PENDING', new Date(), `refund-${runTag}-c`);
    const otherKind = await mk('AMOUNT_MISMATCH', old, `refund-${runTag}-x`);
    const [resolvedRow] = await db
      .insert(paymentIncidents)
      .values({
        kind: 'REFUND_PENDING',
        paymentIntentId: `pi_${randomUUID()}`,
        status: 'RESOLVED',
        details: { amountCents: 100, idempotencyKey: `refund-${runTag}-r` },
        createdAt: old,
      })
      .returning();
    incidentIds.push(resolvedRow!.id);
    const [malformed] = await db
      .insert(paymentIncidents)
      .values({
        kind: 'REFUND_PENDING',
        paymentIntentId: `pi_${randomUUID()}`,
        status: 'OPEN',
        details: { eventId: 'evt_x' },
        createdAt: old,
      })
      .returning();
    incidentIds.push(malformed!.id);

    await mod.runExpirationCron();
    const calls = refundSpy.mock.calls.map((c) => c[0]);
    expect(calls).toContainEqual(
      expect.objectContaining({
        paymentIntentId: failed.paymentIntentId,
        amountCents: 4200,
        idempotencyKey: `refund-${runTag}-a`,
      }),
    );
    expect(calls.some((c) => c.paymentIntentId === recent.paymentIntentId)).toBe(false);
    for (const excluded of [otherKind, resolvedRow!, malformed!]) {
      expect(calls.some((c) => c.paymentIntentId === excluded.paymentIntentId)).toBe(false);
    }
    const rows = await db
      .select()
      .from(paymentIncidents)
      .where(inArray(paymentIncidents.id, [failed.id, pending.id, recent.id]));
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(failed.id)!.status).toBe('RESOLVED');
    expect(byId.get(failed.id)!.details).toMatchObject({ refundId: 're_cron' });
    expect(byId.get(pending.id)!.status).toBe('RESOLVED');
    expect(byId.get(recent.id)!.status).toBe('OPEN');

    // Failure leaves the incident OPEN as REFUND_FAILED.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const again = await mk('REFUND_PENDING', old, `refund-${runTag}-d`);
    refundSpy.mockRejectedValueOnce(new Error('stripe down'));
    await mod.runExpirationCron();
    const [after] = await db
      .select()
      .from(paymentIncidents)
      .where(eq(paymentIncidents.id, again.id));
    expect(after).toMatchObject({ status: 'OPEN', kind: 'REFUND_FAILED' });
  });
});

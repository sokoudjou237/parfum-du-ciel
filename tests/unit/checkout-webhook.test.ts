import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import {
  checkoutIntents,
  orderItems,
  orders,
  paymentIncidents,
  products,
  promotionRedemptions,
  promotions,
  shippingRates,
  shippingZones,
  stockReservations,
  webhookEvents,
} from '@/db/schema';
import { createPgCheckoutRepository } from '@/infra/db';
import {
  createCheckoutOrdersModule,
  generateOrderNumber,
  sha256Hex,
} from '@/modules/checkout-orders';
import type { PaymentProvider, VerifiedWebhookEvent } from '@/ports';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';

const CUSTOMER = {
  email: 'claire@exemple.fr',
  firstName: 'Claire',
  lastName: 'Dupont',
  addressLine1: '10 rue de Metz',
  postalCode: '31000',
  city: 'Toulouse',
  countryCode: 'FR',
};

function fakeProvider(events: Map<string, VerifiedWebhookEvent>): PaymentProvider {
  return {
    createIntent: vi.fn(),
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
}

describe('generateOrderNumber', () => {
  it('produces CMD-YYYY-10 Crockford chars, non sequential', () => {
    const a = generateOrderNumber(new Date('2026-11-30T00:00:00Z'));
    const b = generateOrderNumber(new Date('2026-11-30T00:00:00Z'));
    expect(a).toMatch(/^CMD-2026-[0-9A-HJKMNP-TV-Z]{10}$/);
    expect(a).not.toBe(b);
  });
});

describe('handleStripeWebhook (module, mocked repository)', () => {
  const processPaymentWebhook = vi.fn(async () => ({ outcome: 'ORDER_CREATED' as const }));
  const events = new Map<string, VerifiedWebhookEvent>([
    [
      'ok',
      {
        eventId: 'evt_1',
        type: 'payment_intent.succeeded',
        paymentIntentId: 'pi_1',
        payload: {},
      },
    ],
    ['other', { eventId: 'evt_2', type: 'charge.refunded', payload: {} }],
  ]);
  const mod = createCheckoutOrdersModule({
    repository: {
      withTransaction: vi.fn(),
      releaseDraftBySessionTokenHash: vi.fn(),
      processPaymentWebhook,
    },
    getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    paymentProvider: fakeProvider(events),
  });

  it('rejects missing or invalid signatures without touching the repository', async () => {
    expect(await mod.handleStripeWebhook('ok', null)).toEqual({
      ok: false,
      code: 'INVALID_SIGNATURE',
    });
    expect(await mod.handleStripeWebhook('ok', 'bad')).toEqual({
      ok: false,
      code: 'INVALID_SIGNATURE',
    });
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it('ignores unhandled event types without persisting', async () => {
    const res = await mod.handleStripeWebhook('other', 'valid-sig');
    expect(res).toMatchObject({ ok: true, handled: false });
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it('returns INTERNAL_ERROR when the webhook secret is not configured', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const unconfigured = createCheckoutOrdersModule({
      repository: {
        withTransaction: vi.fn(),
        releaseDraftBySessionTokenHash: vi.fn(),
        processPaymentWebhook,
      },
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      paymentProvider: {
        ...fakeProvider(events),
        verifyWebhook: async () => {
          throw new Error('STRIPE_WEBHOOK_SECRET is not configured');
        },
      },
    });
    expect(await unconfigured.handleStripeWebhook('ok', 'valid-sig')).toEqual({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
  });

  it('returns INTERNAL_ERROR when processing throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    processPaymentWebhook.mockRejectedValueOnce(new Error('sql'));
    expect(await mod.handleStripeWebhook('ok', 'valid-sig')).toEqual({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
  });
});

describe('receipt recording post-commit (mocked repository)', () => {
  const events = new Map<string, VerifiedWebhookEvent>([
    ['ok', { eventId: 'evt_r', type: 'payment_intent.succeeded', paymentIntentId: 'pi_r', payload: {} }],
  ]);
  function build(
    outcome: string,
    getReceiptUrl: () => Promise<string | null>,
  ) {
    const setOrderReceiptUrl = vi.fn(async () => true);
    const provider = { ...fakeProvider(events), getReceiptUrl: vi.fn(getReceiptUrl) };
    const mod = createCheckoutOrdersModule({
      repository: {
        withTransaction: vi.fn(),
        releaseDraftBySessionTokenHash: vi.fn(),
        processPaymentWebhook: vi.fn(async () => ({ outcome, orderId: 'order-1' })) as never,
        setOrderReceiptUrl,
      },
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      paymentProvider: provider,
    });
    return { mod, setOrderReceiptUrl, provider };
  }

  it.each(['ORDER_CREATED', 'RECOVERED'])('stores a stripe receipt on %s', async (outcome) => {
    const t = build(outcome, async () => 'https://pay.stripe.com/receipts/x');
    expect(await t.mod.handleStripeWebhook('ok', 'valid-sig')).toMatchObject({ ok: true });
    expect(t.setOrderReceiptUrl).toHaveBeenCalledWith({
      orderId: 'order-1',
      receiptUrl: 'https://pay.stripe.com/receipts/x',
    });
  });

  it('keeps 200 and stores nothing when receipt lookup throws or is null', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = build('ORDER_CREATED', async () => {
      throw new Error('stripe down');
    });
    expect(await a.mod.handleStripeWebhook('ok', 'valid-sig')).toMatchObject({ ok: true });
    const b = build('ORDER_CREATED', async () => null);
    expect(await b.mod.handleStripeWebhook('ok', 'valid-sig')).toMatchObject({ ok: true });
    expect(a.setOrderReceiptUrl).not.toHaveBeenCalled();
    expect(b.setOrderReceiptUrl).not.toHaveBeenCalled();
  });

  it('rejects non pay.stripe.com URLs', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = build('ORDER_CREATED', async () => 'https://evil.example/receipt');
    await t.mod.handleStripeWebhook('ok', 'valid-sig');
    expect(t.setOrderReceiptUrl).not.toHaveBeenCalled();
  });

  it.each(['DUPLICATE', 'OVERSOLD_REFUNDED', 'EXPIRED_REFUNDED', 'IGNORED_NO_INTENT', 'RELEASED'])(
    'does not call getReceiptUrl on %s',
    async (outcome) => {
      const t = build(outcome, async () => 'https://pay.stripe.com/r');
      await t.mod.handleStripeWebhook('ok', 'valid-sig');
      expect(t.provider.getReceiptUrl).not.toHaveBeenCalled();
    },
  );
});

describe('refund post-commit (mocked repository)', () => {
  it('stays ok and never flags REFUND_FAILED when the RESOLVED update throws after a successful refund', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const events = new Map<string, VerifiedWebhookEvent>([
      [
        'ok',
        {
          eventId: 'evt_r',
          type: 'payment_intent.succeeded',
          paymentIntentId: 'pi_r',
          payload: {},
        },
      ],
    ]);
    const resolvePaymentIncident = vi.fn(async () => {
      throw new Error('db down');
    });
    const provider = fakeProvider(events);
    const mod = createCheckoutOrdersModule({
      repository: {
        withTransaction: vi.fn(),
        releaseDraftBySessionTokenHash: vi.fn(),
        processPaymentWebhook: vi.fn(async () => ({
          outcome: 'EXPIRED_REFUNDED' as const,
          refund: {
            paymentIntentId: 'pi_r',
            amountCents: 100,
            idempotencyKey: 'refund-x',
            incidentId: 'inc_1',
          },
        })),
        resolvePaymentIncident,
      },
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      paymentProvider: provider,
    });
    const res = await mod.handleStripeWebhook('ok', 'valid-sig');
    expect(res).toMatchObject({ ok: true, outcome: 'EXPIRED_REFUNDED' });
    expect(provider.refundIntent).toHaveBeenCalledTimes(1);
    expect(resolvePaymentIncident).toHaveBeenCalledTimes(1);
    expect(resolvePaymentIncident).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'RESOLVED' }),
    );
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

describe.skipIf(!pgReachable)('checkout webhook PostgreSQL integration', () => {
  const runTag = `wh24-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const productIds: string[] = [];
  const sessionHashes: string[] = [];
  const eventIds: string[] = [];
  const promotionIds: string[] = [];
  const pgClient = postgres(process.env.DATABASE_URL!, { max: 8 });
  const db = drizzle(pgClient, { schema });
  const events = new Map<string, VerifiedWebhookEvent>();

  const provider = fakeProvider(events);
  const refundSpy = provider.refundIntent as ReturnType<typeof vi.fn>;
  const mod = createCheckoutOrdersModule({
    repository: createPgCheckoutRepository(),
    getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    getHmacSecret: () => 'pg-test-hmac-secret',
    paymentProvider: provider,
  });

  afterAll(async () => {
    try {
      if (eventIds.length > 0) {
        await db.delete(webhookEvents).where(inArray(webhookEvents.eventId, eventIds));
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
      if (promotionIds.length > 0) {
        await db.delete(promotions).where(inArray(promotions.id, promotionIds));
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

  async function product(overrides: Partial<typeof products.$inferInsert>) {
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
        stockQuantity: 5,
        preorderQuota: 0,
        preorderSoldCount: 0,
        isActive: true,
        ...overrides,
      })
      .returning();
    productIds.push(row!.id);
    return row!;
  }

  /** Reserves a checkout and attaches a payment intent id. */
  async function prepare(
    items: Array<{ productId: string; quantity: number }>,
    total: number,
  ) {
    const token = `${runTag}-${randomUUID()}-session`;
    sessionHashes.push(sha256Hex(token));
    const reserved = await mod.reserveCheckoutIntent({
      checkoutSessionToken: token,
      items,
      expectedTotalTtcCents: total,
      cgvAccepted: true,
      customer: CUSTOMER,
      shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: await rateId() },
    });
    if (!reserved.ok) {
      throw new Error(`reserve failed: ${reserved.reason}`);
    }
    const piId = `pi_${randomUUID()}`;
    const repo = createPgCheckoutRepository();
    await repo.attachPaymentIntent!({
      checkoutIntentId: reserved.data.checkoutIntentId,
      paymentIntentId: piId,
      now: new Date(),
    });
    return { intentId: reserved.data.checkoutIntentId, piId };
  }

  function event(
    type: string,
    piId: string,
    amount: number | null = null,
    eventId = `evt_${randomUUID()}`,
  ): string {
    eventIds.push(eventId);
    const raw = `${type}:${eventId}`;
    events.set(raw, {
      eventId,
      type,
      paymentIntentId: piId,
      payload: amount === null ? {} : { amount_received: amount, currency: 'eur' },
    });
    return raw;
  }

  beforeEach(() => {
    refundSpy.mockClear();
  });

  async function productRow(id: string) {
    const [row] = await db.select().from(products).where(eq(products.id, id));
    return row!;
  }

  it('stores the Stripe receipt URL on the real order and setOrderReceiptUrl is write-once', async () => {
    const p = await product({ stockQuantity: 5 });
    const { intentId, piId } = await prepare([{ productId: p.id, quantity: 1 }], 2500);
    const raw = event('payment_intent.succeeded', piId, 2500);
    const receiptMod = createCheckoutOrdersModule({
      repository: createPgCheckoutRepository(),
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      getHmacSecret: () => 'pg-test-hmac-secret',
      paymentProvider: {
        ...provider,
        getReceiptUrl: vi.fn(async () => 'https://pay.stripe.com/receipts/test'),
      },
    });
    expect(await receiptMod.handleStripeWebhook(raw, 'valid-sig')).toMatchObject({
      ok: true,
      outcome: 'ORDER_CREATED',
    });
    const [order] = await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId));
    expect(order!.receiptUrl).toBe('https://pay.stripe.com/receipts/test');

    const repo = createPgCheckoutRepository();
    expect(
      await repo.setOrderReceiptUrl!({
        orderId: order!.id,
        receiptUrl: 'https://pay.stripe.com/receipts/other',
      }),
    ).toBe(false);
    expect(
      await repo.setOrderReceiptUrl!({
        orderId: 'not-a-uuid',
        receiptUrl: 'https://pay.stripe.com/receipts/other',
      }),
    ).toBe(false);
    const [after] = await db.select().from(orders).where(eq(orders.id, order!.id));
    expect(after!.receiptUrl).toBe('https://pay.stripe.com/receipts/test');
  });

  it('confirms a classic order once, decrements stock, and dedups replays/parallel deliveries', async () => {
    const p = await product({ stockQuantity: 5 });
    const { intentId, piId } = await prepare([{ productId: p.id, quantity: 2 }], 5000);
    const raw = event('payment_intent.succeeded', piId, 5000);

    const results = await Promise.all([
      mod.handleStripeWebhook(raw, 'valid-sig'),
      mod.handleStripeWebhook(raw, 'valid-sig'),
      mod.handleStripeWebhook(raw, 'valid-sig'),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.duplicate)).toHaveLength(2);
    const replay = await mod.handleStripeWebhook(raw, 'valid-sig');
    expect(replay).toMatchObject({ ok: true, duplicate: true });

    const orderRows = await db
      .select()
      .from(orders)
      .where(eq(orders.checkoutIntentId, intentId));
    expect(orderRows).toHaveLength(1);
    const order = orderRows[0]!;
    expect(order.status).toBe('PAID');
    expect(order.orderNumber).toMatch(/^CMD-\d{4}-[0-9A-Z]{10}$/);
    expect(order.trackingTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(order.totalTtcCents).toBe(5000);
    expect(order.userId).toBeNull();

    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ productId: p.id, quantity: 2, reservedPool: 'CLASSIC' });

    expect((await productRow(p.id)).stockQuantity).toBe(3);
    const [intent] = await db
      .select()
      .from(checkoutIntents)
      .where(eq(checkoutIntents.id, intentId));
    expect(intent!.status).toBe('CONFIRMED');
    expect(intent!.confirmedAt).not.toBeNull();
    const reservations = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.checkoutIntentId, intentId));
    expect(reservations.every((r) => r.status === 'CONFIRMED')).toBe(true);
    const journal = await db
      .select()
      .from(webhookEvents)
      .where(eq(webhookEvents.eventId, events.get(raw)!.eventId));
    expect(journal).toHaveLength(1);
  });

  it('handles mixed carts: preorder pool incremented, status PREORDER_PAID, stock never negative', async () => {
    const classic = await product({ stockQuantity: 1 });
    const pre = await product({
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 5,
      preorderSoldCount: 1,
      preorderShipWindow: 'Mi-décembre 2026',
      priceCents: 3000,
    });
    const { intentId, piId } = await prepare(
      [
        { productId: classic.id, quantity: 1 },
        { productId: pre.id, quantity: 2 },
      ],
      8500,
    );
    const res = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', piId, 8500),
      'valid-sig',
    );
    expect(res).toMatchObject({ ok: true, outcome: 'ORDER_CREATED' });

    const [order] = await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId));
    expect(order!.status).toBe('PREORDER_PAID');
    expect(order!.orderType).toBe('MIXED');
    expect((await productRow(classic.id)).stockQuantity).toBe(0);
    const preRow = await productRow(pre.id);
    expect(preRow.preorderSoldCount).toBe(3);
    expect(preRow.stockQuantity).toBe(0);
  });

  it('releases on payment_failed / canceled without touching physical quantities', async () => {
    const p = await product({ stockQuantity: 4 });
    const { intentId, piId } = await prepare([{ productId: p.id, quantity: 1 }], 2500);
    const res = await mod.handleStripeWebhook(
      event('payment_intent.payment_failed', piId),
      'valid-sig',
    );
    expect(res).toMatchObject({ ok: true, outcome: 'RELEASED' });
    expect((await productRow(p.id)).stockQuantity).toBe(4);
    const [intent] = await db
      .select()
      .from(checkoutIntents)
      .where(eq(checkoutIntents.id, intentId));
    expect(intent!.status).toBe('RELEASED');
    const reservations = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.checkoutIntentId, intentId));
    expect(reservations.every((r) => r.status === 'RELEASED')).toBe(true);
    const redemptions = await db
      .select()
      .from(promotionRedemptions)
      .where(eq(promotionRedemptions.checkoutIntentId, intentId));
    expect(redemptions.every((r) => r.status === 'RELEASED')).toBe(true);

    // terminal intent: canceled afterwards has no effect, still 200
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const again = await mod.handleStripeWebhook(
      event('payment_intent.canceled', piId),
      'valid-sig',
    );
    expect(again).toMatchObject({ ok: true, outcome: 'IGNORED_INELIGIBLE' });
    expect((await productRow(p.id)).stockQuantity).toBe(4);
  });

  it('journals succeeded on a non-eligible or unknown intent without creating an order', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = await product({ stockQuantity: 4 });
    const { intentId, piId } = await prepare([{ productId: p.id, quantity: 1 }], 2500);
    await db
      .update(checkoutIntents)
      .set({ status: 'EXPIRED' })
      .where(eq(checkoutIntents.id, intentId));

    const expired = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', piId),
      'valid-sig',
    );
    expect(expired).toMatchObject({ ok: true, outcome: 'IGNORED_INELIGIBLE' });
    expect(
      await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId)),
    ).toHaveLength(0);
    expect((await productRow(p.id)).stockQuantity).toBe(4);

    const unknown = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', `pi_unknown_${randomUUID()}`),
      'valid-sig',
    );
    expect(unknown).toMatchObject({ ok: true, outcome: 'IGNORED_NO_INTENT' });
  });

  it('rolls back everything (including webhook_events) on SQL failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = await product({ stockQuantity: 4 });
    const { intentId, piId } = await prepare([{ productId: p.id, quantity: 1 }], 2500);
    const repo = createPgCheckoutRepository();
    const wrapped = createCheckoutOrdersModule({
      repository: {
        ...repo,
        processPaymentWebhook: (input) =>
          repo.processPaymentWebhook!({
            ...input,
            generateOrderNumber: () => {
              throw new Error('boom');
            },
          }),
      },
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      paymentProvider: fakeProvider(events),
    });
    const raw = event('payment_intent.succeeded', piId, 2500);
    expect(await wrapped.handleStripeWebhook(raw, 'valid-sig')).toEqual({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
    expect((await productRow(p.id)).stockQuantity).toBe(4);
    const [intent] = await db
      .select()
      .from(checkoutIntents)
      .where(eq(checkoutIntents.id, intentId));
    expect(intent!.status).toBe('PAYMENT_CREATED');
    expect(
      await db
        .select()
        .from(webhookEvents)
        .where(eq(webhookEvents.eventId, events.get(raw)!.eventId)),
    ).toHaveLength(0);

    // Stripe retry succeeds
    expect(await mod.handleStripeWebhook(raw, 'valid-sig')).toMatchObject({
      ok: true,
      outcome: 'ORDER_CREATED',
    });
    expect((await productRow(p.id)).stockQuantity).toBe(3);
  });

  async function intentStatus(id: string) {
    const [row] = await db.select().from(checkoutIntents).where(eq(checkoutIntents.id, id));
    return row!.status;
  }

  /** Simulates the cron: intent + reservations EXPIRED (or RELEASED). */
  async function expire(intentId: string, status: 'EXPIRED' | 'RELEASED' = 'EXPIRED') {
    await db.update(checkoutIntents).set({ status }).where(eq(checkoutIntents.id, intentId));
    await db
      .update(stockReservations)
      .set({ status: status === 'EXPIRED' ? 'EXPIRED' : 'RELEASED' })
      .where(eq(stockReservations.checkoutIntentId, intentId));
    await db
      .update(promotionRedemptions)
      .set({ status: status === 'EXPIRED' ? 'EXPIRED' : 'RELEASED' })
      .where(eq(promotionRedemptions.checkoutIntentId, intentId));
  }

  async function incidents(piId: string) {
    return db.select().from(paymentIncidents).where(eq(paymentIncidents.paymentIntentId, piId));
  }

  it('does not confirm when CLASSIC stock is insufficient at confirm time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = await product({ stockQuantity: 2 });
    const { intentId, piId } = await prepare([{ productId: p.id, quantity: 2 }], 5000);
    await db.update(products).set({ stockQuantity: 1 }).where(eq(products.id, p.id));
    const res = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', piId, 5000),
      'valid-sig',
    );
    expect(res).toMatchObject({ ok: true, outcome: 'OVERSOLD_REFUNDED' });
    expect(await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId))).toHaveLength(0);
    const inc = await incidents(piId);
    expect(inc).toHaveLength(1);
    expect(inc[0]!.kind).toBe('REFUND_PENDING');
    expect(inc[0]!.status).toBe('RESOLVED');
    expect((await productRow(p.id)).stockQuantity).toBe(1);
    expect(await intentStatus(intentId)).toBe('OVERSOLD_REFUNDED');
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(refundSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentIntentId: piId,
        amountCents: 5000,
        idempotencyKey: `refund-${intentId}`,
        reason: 'requested_by_customer',
      }),
    );
  });

  it('does not confirm when the preorder quota is exceeded at confirm time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = await product({
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 3,
      preorderSoldCount: 0,
      preorderShipWindow: 'Mi-décembre 2026',
      priceCents: 3000,
    });
    const { intentId, piId } = await prepare([{ productId: p.id, quantity: 2 }], 6000);
    await db.update(products).set({ preorderSoldCount: 2 }).where(eq(products.id, p.id));
    const res = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', piId, 6000),
      'valid-sig',
    );
    expect(res).toMatchObject({ ok: true, outcome: 'OVERSOLD_REFUNDED' });
    expect(await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId))).toHaveLength(0);
    const inc = await incidents(piId);
    expect(inc).toHaveLength(1);
    expect(inc[0]!.kind).toBe('REFUND_PENDING');
    expect((await productRow(p.id)).preorderSoldCount).toBe(2);
  });

  it('does not confirm on amount mismatch or missing amount_received', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = await product({ stockQuantity: 5 });
    const { intentId, piId } = await prepare([{ productId: p.id, quantity: 1 }], 2500);
    const bad = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', piId, 1),
      'valid-sig',
    );
    expect(bad).toMatchObject({ ok: true, outcome: 'IGNORED_AMOUNT_MISMATCH' });
    const missing = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', piId),
      'valid-sig',
    );
    expect(missing).toMatchObject({ ok: true, outcome: 'IGNORED_AMOUNT_MISMATCH' });
    expect(await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId))).toHaveLength(0);
    const inc = await incidents(piId);
    expect(inc.length).toBeGreaterThan(0);
    expect(inc.every((i) => i.kind === 'AMOUNT_MISMATCH')).toBe(true);
    expect((await productRow(p.id)).stockQuantity).toBe(5);
  });

  it('confirms a real promotion redemption with order_id, and releases it on failure', async () => {
    const promoId = randomUUID();
    const code = `P_${runTag}_${promoId.slice(0, 6)}`.toUpperCase();
    await db.insert(promotions).values({
      id: promoId,
      name: `Promo ${runTag}`,
      code,
      scope: 'CART',
      discountType: 'FIXED_CENTS',
      discountValue: 500,
      minSubtotalCents: 0,
      isStackable: false,
      isActive: true,
    });
    promotionIds.push(promoId);
    const p = await product({ stockQuantity: 5, priceCents: 2500 });
    const rId = await rateId();

    async function reserveWithPromo() {
      const token = `${runTag}-${randomUUID()}-session`;
      sessionHashes.push(sha256Hex(token));
      const reserved = await mod.reserveCheckoutIntent({
        checkoutSessionToken: token,
        items: [{ productId: p.id, quantity: 1 }],
        promoCode: code,
        expectedTotalTtcCents: 2000,
        cgvAccepted: true,
        customer: CUSTOMER,
        shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rId },
      });
      if (!reserved.ok) {
        throw new Error(`reserve failed: ${reserved.reason}`);
      }
      const piId = `pi_${randomUUID()}`;
      await createPgCheckoutRepository().attachPaymentIntent!({
        checkoutIntentId: reserved.data.checkoutIntentId,
        paymentIntentId: piId,
        now: new Date(),
      });
      return { intentId: reserved.data.checkoutIntentId, piId };
    }

    const a = await reserveWithPromo();
    await mod.handleStripeWebhook(event('payment_intent.succeeded', a.piId, 2000), 'valid-sig');
    const [order] = await db.select().from(orders).where(eq(orders.checkoutIntentId, a.intentId));
    const redA = await db
      .select()
      .from(promotionRedemptions)
      .where(eq(promotionRedemptions.checkoutIntentId, a.intentId));
    expect(redA.length).toBeGreaterThan(0);
    expect(redA.every((r) => r.status === 'CONFIRMED' && r.orderId === order!.id)).toBe(true);

    const b = await reserveWithPromo();
    await mod.handleStripeWebhook(event('payment_intent.payment_failed', b.piId), 'valid-sig');
    const redB = await db
      .select()
      .from(promotionRedemptions)
      .where(eq(promotionRedemptions.checkoutIntentId, b.intentId));
    expect(redB.length).toBeGreaterThan(0);
    expect(redB.every((r) => r.status === 'RELEASED')).toBe(true);
  });
  it('recovers an EXPIRED intent when residual stock suffices (parallel + replay safe)', async () => {
    const p = await product({ stockQuantity: 5 });
    const { intentId, piId } = await prepare([{ productId: p.id, quantity: 2 }], 5000);
    await expire(intentId, 'EXPIRED');
    const raw = event('payment_intent.succeeded', piId, 5000);
    const other = event('payment_intent.succeeded', piId, 5000);
    const results = await Promise.all([
      mod.handleStripeWebhook(raw, 'valid-sig'),
      mod.handleStripeWebhook(raw, 'valid-sig'),
      mod.handleStripeWebhook(other, 'valid-sig'),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.outcome === 'RECOVERED')).toHaveLength(1);
    const orderRows = await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId));
    expect(orderRows).toHaveLength(1);
    expect(orderRows[0]!.status).toBe('PAID');
    expect((await productRow(p.id)).stockQuantity).toBe(3);
    expect(await intentStatus(intentId)).toBe('EXPIRED_RECOVERY_CONFIRMED');
    const reservations = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.checkoutIntentId, intentId));
    expect(reservations.every((r) => r.status === 'CONFIRMED')).toBe(true);
    // Les deux événements (raw, other) courent en parallèle : lequel gagne n'est pas déterministe.
    // Exactement un journal « RECOVERED » ; l'autre (s'il existe) est refusé car l'intent est déjà récupéré.
    const journals = await db
      .select()
      .from(webhookEvents)
      .where(
        inArray(webhookEvents.eventId, [
          events.get(raw)!.eventId,
          events.get(other)!.eventId,
        ]),
      );
    expect(journals.filter((j) => j.outcome === 'RECOVERED')).toHaveLength(1);
    expect(
      journals.every((j) => j.outcome === 'RECOVERED' || j.outcome === 'IGNORED_INELIGIBLE'),
    ).toBe(true);
    expect(refundSpy).not.toHaveBeenCalled();
  });

  it('recovers after payment_failed (RELEASED) then succeeded, honoring the promotion', async () => {
    const promoId = randomUUID();
    const code = `R_${runTag}_${promoId.slice(0, 6)}`.toUpperCase();
    await db.insert(promotions).values({
      id: promoId,
      name: `Promo ${runTag}`,
      code,
      scope: 'CART',
      discountType: 'FIXED_CENTS',
      discountValue: 500,
      minSubtotalCents: 0,
      isStackable: false,
      isActive: true,
    });
    promotionIds.push(promoId);
    const p = await product({ stockQuantity: 5, priceCents: 2500 });
    const token = `${runTag}-${randomUUID()}-session`;
    sessionHashes.push(sha256Hex(token));
    const reserved = await mod.reserveCheckoutIntent({
      checkoutSessionToken: token,
      items: [{ productId: p.id, quantity: 1 }],
      promoCode: code,
      expectedTotalTtcCents: 2000,
      cgvAccepted: true,
      customer: CUSTOMER,
      shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: await rateId() },
    });
    if (!reserved.ok) {
      throw new Error('reserve failed');
    }
    const intentId = reserved.data.checkoutIntentId;
    const piId = `pi_${randomUUID()}`;
    await createPgCheckoutRepository().attachPaymentIntent!({
      checkoutIntentId: intentId,
      paymentIntentId: piId,
      now: new Date(),
    });
    await mod.handleStripeWebhook(event('payment_intent.payment_failed', piId), 'valid-sig');
    expect(await intentStatus(intentId)).toBe('RELEASED');
    const res = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', piId, 2000),
      'valid-sig',
    );
    expect(res).toMatchObject({ ok: true, outcome: 'RECOVERED' });
    const [order] = await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId));
    expect(order).toBeDefined();
    expect((await productRow(p.id)).stockQuantity).toBe(4);
    const reds = await db
      .select()
      .from(promotionRedemptions)
      .where(eq(promotionRedemptions.checkoutIntentId, intentId));
    expect(reds.length).toBeGreaterThan(0);
    expect(reds.every((r) => r.status === 'CONFIRMED' && r.orderId === order!.id)).toBe(true);
  });

  it('refunds once (EXPIRED_REFUNDED) when another active reservation took the stock', async () => {
    const p = await product({ stockQuantity: 2 });
    const a = await prepare([{ productId: p.id, quantity: 2 }], 5000);
    await expire(a.intentId, 'EXPIRED');
    // another customer reserves the whole stock while A is expired
    await prepare([{ productId: p.id, quantity: 2 }], 5000);
    const raw = event('payment_intent.succeeded', a.piId, 5000);
    const results = await Promise.all([
      mod.handleStripeWebhook(raw, 'valid-sig'),
      mod.handleStripeWebhook(raw, 'valid-sig'),
    ]);
    expect(results.filter((r) => r.ok && r.outcome === 'EXPIRED_REFUNDED')).toHaveLength(1);
    expect(await db.select().from(orders).where(eq(orders.checkoutIntentId, a.intentId))).toHaveLength(0);
    expect((await productRow(p.id)).stockQuantity).toBe(2);
    expect(await intentStatus(a.intentId)).toBe('EXPIRED_REFUNDED');
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(refundSpy).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: `refund-${a.intentId}`, amountCents: 5000 }),
    );
    const inc = await incidents(a.piId);
    expect(inc).toHaveLength(1);
    expect(inc[0]).toMatchObject({ kind: 'REFUND_PENDING', status: 'RESOLVED' });
    expect((inc[0]!.details as Record<string, unknown>).refundId).toBe('re_test');
  });

  it('keeps the incident OPEN as REFUND_FAILED and still answers 200 when Stripe refund fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = await product({ stockQuantity: 1 });
    const a = await prepare([{ productId: p.id, quantity: 1 }], 2500);
    await expire(a.intentId, 'RELEASED');
    await db.update(products).set({ stockQuantity: 0 }).where(eq(products.id, p.id));
    refundSpy.mockRejectedValueOnce(new Error('stripe down'));
    const res = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', a.piId, 2500),
      'valid-sig',
    );
    expect(res).toMatchObject({ ok: true, outcome: 'EXPIRED_REFUNDED' });
    const inc = await incidents(a.piId);
    expect(inc).toHaveLength(1);
    expect(inc[0]).toMatchObject({ kind: 'REFUND_FAILED', status: 'OPEN' });
    expect((await productRow(p.id)).stockQuantity).toBe(0);
  });

  it('never exceeds the preorder quota on a late succeeded', async () => {
    const p = await product({
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 3,
      preorderSoldCount: 0,
      preorderShipWindow: 'Mi-décembre 2026',
      priceCents: 3000,
    });
    const a = await prepare([{ productId: p.id, quantity: 2 }], 6000);
    await expire(a.intentId, 'EXPIRED');
    await db.update(products).set({ preorderSoldCount: 2 }).where(eq(products.id, p.id));
    const res = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', a.piId, 6000),
      'valid-sig',
    );
    expect(res).toMatchObject({ ok: true, outcome: 'EXPIRED_REFUNDED' });
    expect((await productRow(p.id)).preorderSoldCount).toBe(2);
    expect(await db.select().from(orders).where(eq(orders.checkoutIntentId, a.intentId))).toHaveLength(0);
  });

  it('flags a late succeeded with amount mismatch without order nor refund', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = await product({ stockQuantity: 5 });
    const a = await prepare([{ productId: p.id, quantity: 1 }], 2500);
    await expire(a.intentId, 'EXPIRED');
    const res = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', a.piId, 1),
      'valid-sig',
    );
    expect(res).toMatchObject({ ok: true, outcome: 'IGNORED_AMOUNT_MISMATCH' });
    expect(refundSpy).not.toHaveBeenCalled();
    const inc = await incidents(a.piId);
    expect(inc.map((i) => i.kind)).toEqual(['AMOUNT_MISMATCH']);
    expect(await db.select().from(orders).where(eq(orders.checkoutIntentId, a.intentId))).toHaveLength(0);
    expect((await productRow(p.id)).stockQuantity).toBe(5);
  });
});

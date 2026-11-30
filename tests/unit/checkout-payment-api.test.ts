import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { NextRequest } from 'next/server';
import postgres from 'postgres';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import {
  checkoutIntents,
  products,
  shippingRates,
  shippingZones,
  stockReservations,
  type ProductRow,
  type ShippingRateRow,
  type ShippingZoneRow,
} from '@/db/schema';
import { createPgCheckoutRepository, createPgRateLimitStore } from '@/infra/db';
import * as containerMod from '@/lib/container';
import {
  CHECKOUT_INITIATE_RATE_LIMIT_MAX,
  CHECKOUT_SESSION_COOKIE_NAME,
  createCheckoutOrdersModule,
  sha256Hex,
  signCheckoutSessionCookie,
  verifyCheckoutSessionCookie,
  type CheckoutIntentStatusRecord,
  type CheckoutRepository,
  type CheckoutReservationTransactionContext,
  type InsertCheckoutIntentRecord,
  type ReleaseCheckoutDraftResult,
} from '@/modules/checkout-orders';
import type {
  CartProductRecord,
  ShippingZoneWithRatesRecord,
} from '@/modules/pricing-shipping';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';
import type { PaymentProvider, RateLimitStore } from '@/ports';
import { POST as initiatePaymentPost } from '@/app/api/checkout/initiate-payment/route';
import { POST as releaseDraftPost } from '@/app/api/checkout/release-draft/route';
import { GET as statusGet } from '@/app/api/checkout/status/route';

const NOW = new Date('2026-11-28T12:00:00.000Z');
const TEST_HMAC_SECRET = 'test-checkout-hmac-secret-0123456789abcdef';

function makeProduct(overrides: Partial<ProductRow> = {}): ProductRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'agenda-2027-essentiel',
    sku: 'PDC-2027-AG-001',
    title: 'Agenda 2027 — L’Essentiel',
    subtitle: null,
    description: 'Agenda',
    priceCents: 3200,
    compareAtPriceCents: null,
    weightGrams: 420,
    shippingFormat: 'STANDARD',
    saleMode: 'PREORDER',
    stockQuantity: 0,
    preorderQuota: 10,
    preorderSoldCount: 0,
    preorderShipWindow: 'Expédition estimée mi-décembre 2026',
    lowStockThreshold: 2,
    isFeatured: false,
    isActive: true,
    sortOrder: 1,
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeZones(): ShippingZoneWithRatesRecord[] {
  const zoneId = '22222222-2222-4222-8222-222222222222';
  const zone: ShippingZoneRow = {
    id: zoneId,
    code: 'FR_METRO',
    name: 'France métropolitaine',
    description: null,
    countryCodes: ['FR'],
    postalPrefixes: [],
    freeShippingThresholdCents: 6000,
    customsMode: 'NONE',
    customsSurchargeCents: 0,
    customsNotice: null,
    pickupDistrict: null,
    pickupInstructions: null,
    isActive: true,
    sortOrder: 2,
    createdAt: NOW,
    updatedAt: NOW,
  };
  const rate: ShippingRateRow = {
    id: '33333333-3333-4333-8333-333333333333',
    zoneId,
    carrierMethod: 'HOME_STANDARD',
    label: 'Colissimo Domicile',
    estimatedDaysLabel: '3 à 5 jours ouvrés',
    formatFilter: 'STANDARD',
    minWeightGrams: 0,
    maxWeightGrams: 2000,
    priceCents: 590,
    isActive: true,
    sortOrder: 1,
    createdAt: NOW,
    updatedAt: NOW,
  };
  return [{ zone, rates: [rate] }];
}

function createInMemoryRateLimitStore(): RateLimitStore {
  const counts = new Map<string, number>();
  return {
    async consume(input) {
      const next = (counts.get(input.key) ?? 0) + 1;
      counts.set(input.key, next);
      return {
        allowed: next <= input.limit,
        count: next,
        remaining: Math.max(0, input.limit - next),
        resetAt: new Date((input.now ?? NOW).getTime() + input.windowSeconds * 1000),
      };
    },
  };
}

function createTestRepo(product = makeProduct()) {
  const intents = new Map<
    string,
    InsertCheckoutIntentRecord & {
      id: string;
      status: CheckoutIntentStatusRecord['status'];
      paymentIntentId: string | null;
      releasedAt: Date | null;
      confirmedAt: Date | null;
    }
  >();
  const eventsLog: string[] = [];

  const repository: CheckoutRepository = {
    async withTransaction<T>(
      fn: (tx: CheckoutReservationTransactionContext) => Promise<T>,
    ): Promise<T> {
      const tx: CheckoutReservationTransactionContext = {
        async lockSession() {},
        async lockProductsForUpdate(ids): Promise<CartProductRecord[]> {
          return ids.includes(product.id)
            ? [
                {
                  product,
                  categoryIds: [],
                  primaryImageUrl: null,
                  primaryImageAlt: product.title,
                },
              ]
            : [];
        },
        async lockPromotionsForUpdate() {
          return [];
        },
        async releaseSessionReservations(sessionHash): Promise<ReleaseCheckoutDraftResult> {
          const releasedPiIds: string[] = [];
          let count = 0;
          for (const intent of intents.values()) {
            if (
              intent.checkoutSessionTokenHash === sessionHash &&
              (intent.status === 'INITIATED' || intent.status === 'PAYMENT_CREATED')
            ) {
              intent.status = 'RELEASED';
              count += 1;
              if (intent.paymentIntentId) {
                releasedPiIds.push(intent.paymentIntentId);
              }
            }
          }
          return {
            releasedIntentsCount: count,
            releasedReservationsCount: count,
            releasedRedemptionsCount: 0,
            ...(releasedPiIds.length > 0 ? { releasedPaymentIntentIds: releasedPiIds } : {}),
          };
        },
        async countActiveReservedByProductIds() {
          return {};
        },
        async getPromotionUsageCounts() {
          return {};
        },
        async findActiveShippingZonesWithRates() {
          return makeZones();
        },
        async findStoreSettings() {
          return null;
        },
        async insertCheckoutIntent(input) {
          const id = randomUUID();
          intents.set(id, {
            ...input,
            id,
            status: 'INITIATED',
            paymentIntentId: null,
            releasedAt: null,
            confirmedAt: null,
          });
          eventsLog.push('db:commit_intent');
          return { id };
        },
        async insertStockReservations() {},
        async insertPromotionRedemptions() {},
      };
      return fn(tx);
    },

    async releaseDraftBySessionTokenHash(sessionHash, now) {
      const releasedPiIds: string[] = [];
      let count = 0;
      for (const intent of intents.values()) {
        if (
          intent.checkoutSessionTokenHash === sessionHash &&
          (intent.status === 'INITIATED' || intent.status === 'PAYMENT_CREATED')
        ) {
          intent.status = 'RELEASED';
          intent.releasedAt = now;
          count += 1;
          if (intent.paymentIntentId) {
            releasedPiIds.push(intent.paymentIntentId);
          }
        }
      }
      eventsLog.push('db:release_draft');
      return {
        releasedIntentsCount: count,
        releasedReservationsCount: count,
        releasedRedemptionsCount: 0,
        ...(releasedPiIds.length > 0 ? { releasedPaymentIntentIds: releasedPiIds } : {}),
      };
    },

    async attachPaymentIntent({ checkoutIntentId, paymentIntentId }) {
      const intent = intents.get(checkoutIntentId);
      if (!intent || intent.status !== 'INITIATED') {
        return false;
      }
      intent.paymentIntentId = paymentIntentId;
      intent.status = 'PAYMENT_CREATED';
      eventsLog.push('db:attach_payment_intent');
      return true;
    },

    async releaseCheckoutIntentById({ checkoutIntentId, now }) {
      const intent = intents.get(checkoutIntentId);
      if (
        !intent ||
        (intent.status !== 'INITIATED' && intent.status !== 'PAYMENT_CREATED')
      ) {
        return false;
      }
      intent.status = 'RELEASED';
      intent.releasedAt = now;
      eventsLog.push('db:compensate_release_by_id');
      return true;
    },

    async findLatestCheckoutIntentBySession({ sessionTokenHash, checkoutIntentId }) {
      const matches = Array.from(intents.values()).filter(
        (intent) =>
          intent.checkoutSessionTokenHash === sessionTokenHash &&
          (!checkoutIntentId || intent.id === checkoutIntentId),
      );
      const latest = matches[matches.length - 1];
      if (!latest) {
        return null;
      }
      return {
        id: latest.id,
        status: latest.status,
        paymentIntentId: latest.paymentIntentId,
        orderType: latest.orderType,
        consolidatedShipWindow: latest.consolidatedShipWindow,
        totalTtcCents: latest.totalTtcCents,
        currency: 'eur',
        expiresAt: latest.expiresAt,
        confirmedAt: latest.confirmedAt,
        releasedAt: latest.releasedAt,
      };
    },
  };

  return { repository, intents, eventsLog };
}

function makeMockPaymentProvider(eventsLog: string[] = []): PaymentProvider {
  return {
    createIntent: vi.fn(async () => {
      eventsLog.push('stripe:create_intent');
      return {
        paymentIntentId: 'pi_mock_001',
        clientSecret: 'pi_mock_001_secret_xyz',
        status: 'requires_payment_method' as const,
      };
    }),
    cancelIntent: vi.fn(async () => {
      eventsLog.push('stripe:cancel_intent');
    }),
    refundIntent: vi.fn(async () => ({ refundId: 're_mock_1' })),
    getReceiptUrl: vi.fn(async () => null),
    verifyWebhook: vi.fn(async () => ({
      eventId: 'evt_1',
      type: 'payment_intent.succeeded',
      payload: {},
    })),
  };
}

const VALID_BODY = {
  items: [{ productId: '11111111-1111-4111-8111-111111111111', quantity: 1 }],
  promoCode: null,
  expectedTotalTtcCents: 3790, // 3200 + 590
  cgvAccepted: true,
  customer: {
    email: 'claire@parfumduciel.fr',
    firstName: 'Claire',
    lastName: 'Dupont',
    addressLine1: '10 rue de Metz',
    postalCode: '31000',
    city: 'Toulouse',
    countryCode: 'FR',
    billingSameAsShipping: true,
  },
  shipping: {
    selectedZoneCode: 'FR_METRO',
    selectedRateId: '33333333-3333-4333-8333-333333333333',
    selectedCarrierMethod: 'HOME_STANDARD',
    relayPointName: null,
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Story 2.3 — Checkout session cookie HMAC & /api/checkout/* routes', () => {
  it('signs and verifies checkout_session cookies via timingSafeEqual and rejects tampering', () => {
    const token = 'session-token-0123456789abcdef';
    const intentId = randomUUID();
    const signed = signCheckoutSessionCookie(
      { sessionToken: token, checkoutIntentId: intentId, issuedAt: NOW.getTime() },
      TEST_HMAC_SECRET,
    );

    expect(signed).toMatch(/^[A-Za-z0-9_-]+\.[0-9a-f]{64}$/);
    expect(verifyCheckoutSessionCookie(signed, TEST_HMAC_SECRET, NOW.getTime())).toEqual({
      sessionToken: token,
      checkoutIntentId: intentId,
      issuedAt: NOW.getTime(),
    });

    const [encoded, sig] = signed.split('.');
    const tamperedSig = `${sig!.slice(0, -1)}${sig!.endsWith('0') ? '1' : '0'}`;
    expect(verifyCheckoutSessionCookie(`${encoded}.${tamperedSig}`, TEST_HMAC_SECRET, NOW.getTime())).toBeNull();
    expect(verifyCheckoutSessionCookie(`${encoded}x.${sig}`, TEST_HMAC_SECRET, NOW.getTime())).toBeNull();
    expect(verifyCheckoutSessionCookie(signed, 'wrong-secret', NOW.getTime())).toBeNull();
    expect(verifyCheckoutSessionCookie(null, TEST_HMAC_SECRET, NOW.getTime())).toBeNull();
  });

  it('POST /api/checkout/initiate-payment enforces <= 50 units, 409 PRICE_CHANGED, nominal DB-before-Stripe + HttpOnly cookie, and 429 rate-limit', async () => {
    const { repository, intents, eventsLog } = createTestRepo();
    const paymentProvider = makeMockPaymentProvider(eventsLog);
    const rateLimitStore = createInMemoryRateLimitStore();
    const checkoutOrders = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore,
      paymentProvider,
    });

    vi.spyOn(containerMod, 'getContainer').mockReturnValue({
      checkoutOrders,
    } as unknown as containerMod.AppContainer);

    // 1. Over 50 total units -> 400 VALIDATION_ERROR, 0 reservation, 0 Stripe
    const over50Req = new NextRequest('http://localhost/api/checkout/initiate-payment', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.10' },
      body: JSON.stringify({
        ...VALID_BODY,
        items: [
          { productId: '11111111-1111-4111-8111-111111111111', quantity: 51 },
        ],
      }),
    });
    const over50Res = await initiatePaymentPost(over50Req);
    expect(over50Res.status).toBe(400);
    expect(over50Res.headers.get('cache-control')).toBe('no-store');
    expect(paymentProvider.createIntent).not.toHaveBeenCalled();

    // 2. 409 PRICE_CHANGED -> 0 reservation, 0 Stripe
    const priceChangedReq = new NextRequest(
      'http://localhost/api/checkout/initiate-payment',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.10' },
        body: JSON.stringify({
          ...VALID_BODY,
          expectedTotalTtcCents: 9999,
        }),
      },
    );
    const priceChangedRes = await initiatePaymentPost(priceChangedReq);
    expect(priceChangedRes.status).toBe(409);
    const priceChangedJson = await priceChangedRes.json();
    expect(priceChangedJson.reason).toBe('PRICE_CHANGED');
    expect(priceChangedJson.details.serverTotalTtcCents).toBe(3790);
    expect(intents.size).toBe(0);
    expect(paymentProvider.createIntent).not.toHaveBeenCalled();

    // 3. Nominal initiation -> commits DB before Stripe, attaches PAYMENT_CREATED, sets signed HttpOnly cookie
    const nominalReq = new NextRequest('http://localhost/api/checkout/initiate-payment', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.10' },
      body: JSON.stringify(VALID_BODY),
    });
    const nominalRes = await initiatePaymentPost(nominalReq);
    expect(nominalRes.status).toBe(200);
    expect(nominalRes.headers.get('cache-control')).toBe('no-store');
    const nominalJson = await nominalRes.json();
    expect(nominalJson.ok).toBe(true);
    expect(nominalJson.data.clientSecret).toBe('pi_mock_001_secret_xyz');
    expect(nominalJson.data.amountCents).toBe(3790);
    expect(eventsLog).toEqual([
      'db:commit_intent',
      'stripe:create_intent',
      'db:attach_payment_intent',
    ]);

    const setCookieHeader = nominalRes.headers.get('set-cookie') ?? '';
    expect(setCookieHeader).toContain(`${CHECKOUT_SESSION_COOKIE_NAME}=`);
    expect(setCookieHeader.toLowerCase()).toContain('httponly');
    expect(setCookieHeader.toLowerCase()).toContain('samesite=lax');

    const createArg = (paymentProvider.createIntent as ReturnType<typeof vi.fn>).mock
      .calls[0]![0] as { receiptEmail?: string; metadata?: Record<string, string> };
    expect(createArg.receiptEmail).toBe(VALID_BODY.customer.email.trim().toLowerCase());
    expect(JSON.stringify(createArg.metadata)).not.toContain('@');

    const storedIntent = Array.from(intents.values())[0]!;
    expect(storedIntent.status).toBe('PAYMENT_CREATED');
    expect(storedIntent.paymentIntentId).toBe('pi_mock_001');

    // 4. Rate-limit (> 15 initiations / 15 min per x-real-ip) -> 429 RATE_LIMITED
    for (let i = 3; i <= CHECKOUT_INITIATE_RATE_LIMIT_MAX; i += 1) {
      const r = await initiatePaymentPost(
        new NextRequest('http://localhost/api/checkout/initiate-payment', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.10' },
          body: JSON.stringify({ ...VALID_BODY, expectedTotalTtcCents: 9999 }),
        }),
      );
      expect(r.status).toBe(409);
    }

    const callsBeforeRateLimit = (paymentProvider.createIntent as ReturnType<typeof vi.fn>).mock.calls.length;
    const rateLimitedRes = await initiatePaymentPost(
      new NextRequest('http://localhost/api/checkout/initiate-payment', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.10' },
        body: JSON.stringify(VALID_BODY),
      }),
    );
    expect(rateLimitedRes.status).toBe(429);
    const rateLimitedJson = await rateLimitedRes.json();
    expect(rateLimitedJson.reason).toBe('RATE_LIMITED');
    expect(
      (paymentProvider.createIntent as ReturnType<typeof vi.fn>).mock.calls.length,
    ).toBe(callsBeforeRateLimit);
  });

  it('compensates immediately via releaseCheckoutIntentById and returns 502 when Stripe createIntent fails', async () => {
    const { repository, intents, eventsLog } = createTestRepo();
    const paymentProvider: PaymentProvider = {
      ...makeMockPaymentProvider(eventsLog),
      createIntent: vi.fn(async () => {
        eventsLog.push('stripe:create_intent_fail');
        throw new Error('Stripe 503');
      }),
    };
    const checkoutOrders = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore: createInMemoryRateLimitStore(),
      paymentProvider,
    });
    vi.spyOn(containerMod, 'getContainer').mockReturnValue({
      checkoutOrders,
    } as unknown as containerMod.AppContainer);

    const res = await initiatePaymentPost(
      new NextRequest('http://localhost/api/checkout/initiate-payment', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.20' },
        body: JSON.stringify(VALID_BODY),
      }),
    );

    expect(res.status).toBe(502);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(eventsLog).toEqual([
      'db:commit_intent',
      'stripe:create_intent_fail',
      'db:compensate_release_by_id',
    ]);
    const intent = Array.from(intents.values())[0]!;
    expect(intent.status).toBe('RELEASED');
  });

  it('GET /api/checkout/status rejects missing/invalid cookie (even with ?payment_intent=) with 401 and returns status with signed cookie', async () => {
    const { repository } = createTestRepo();
    const paymentProvider = makeMockPaymentProvider();
    const checkoutOrders = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore: createInMemoryRateLimitStore(),
      paymentProvider,
    });
    vi.spyOn(containerMod, 'getContainer').mockReturnValue({
      checkoutOrders,
    } as unknown as containerMod.AppContainer);

    // No cookie, even with ?payment_intent=pi_mock_001 -> 401
    const unauthRes = await statusGet(
      new NextRequest('http://localhost/api/checkout/status?payment_intent=pi_mock_001'),
    );
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get('cache-control')).toBe('no-store');

    // Initiate nominal payment to get signed cookie
    const initRes = await initiatePaymentPost(
      new NextRequest('http://localhost/api/checkout/initiate-payment', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.30' },
        body: JSON.stringify(VALID_BODY),
      }),
    );
    const cookiePair = initRes.cookies.get(CHECKOUT_SESSION_COOKIE_NAME);
    expect(cookiePair?.value).toBeTruthy();

    const authReq = new NextRequest('http://localhost/api/checkout/status', {
      headers: {
        cookie: `${CHECKOUT_SESSION_COOKIE_NAME}=${cookiePair!.value}`,
      },
    });
    const statusRes = await statusGet(authReq);
    expect(statusRes.status).toBe(200);
    expect(statusRes.headers.get('cache-control')).toBe('no-store');
    const statusJson = await statusRes.json();
    expect(statusJson.ok).toBe(true);
    expect(statusJson.data.status).toBe('PAYMENT_CREATED');
    expect(statusJson.data.isConfirmed).toBe(false);
  });

  it('POST /api/checkout/release-draft is idempotent without cookie, cancels PaymentIntent on valid cookie, and clears cookie', async () => {
    const { repository, intents, eventsLog } = createTestRepo();
    const paymentProvider = makeMockPaymentProvider(eventsLog);
    const checkoutOrders = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore: createInMemoryRateLimitStore(),
      paymentProvider,
    });
    vi.spyOn(containerMod, 'getContainer').mockReturnValue({
      checkoutOrders,
    } as unknown as containerMod.AppContainer);

    // Idempotent with no cookie
    const emptyReleaseRes = await releaseDraftPost(
      new NextRequest('http://localhost/api/checkout/release-draft', {
        method: 'POST',
      }),
    );
    expect(emptyReleaseRes.status).toBe(200);
    expect(emptyReleaseRes.headers.get('cache-control')).toBe('no-store');
    expect((await emptyReleaseRes.json()).data.releasedIntentsCount).toBe(0);

    // Initiate then release
    const initRes = await initiatePaymentPost(
      new NextRequest('http://localhost/api/checkout/initiate-payment', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.40' },
        body: JSON.stringify(VALID_BODY),
      }),
    );
    const cookieVal = initRes.cookies.get(CHECKOUT_SESSION_COOKIE_NAME)!.value;

    const releaseRes = await releaseDraftPost(
      new NextRequest('http://localhost/api/checkout/release-draft', {
        method: 'POST',
        headers: {
          cookie: `${CHECKOUT_SESSION_COOKIE_NAME}=${cookieVal}`,
        },
      }),
    );
    expect(releaseRes.status).toBe(200);
    const releaseJson = await releaseRes.json();
    expect(releaseJson.data.releasedIntentsCount).toBe(1);
    expect(paymentProvider.cancelIntent).toHaveBeenCalledWith('pi_mock_001');
    expect(releaseRes.headers.get('set-cookie')).toContain('Max-Age=0');

    const intent = Array.from(intents.values())[0]!;
    expect(intent.status).toBe('RELEASED');
  });

  it('rejects expired/future-skewed checkout_session cookies and clears invalid cookies on release-draft 401', async () => {
    const token = 'session-token-0123456789abcdef';
    const intentId = randomUUID();
    const issuedAt = NOW.getTime();
    const signed = signCheckoutSessionCookie(
      { sessionToken: token, checkoutIntentId: intentId, issuedAt },
      TEST_HMAC_SECRET,
    );

    // 25h later -> expired
    expect(
      verifyCheckoutSessionCookie(signed, TEST_HMAC_SECRET, issuedAt + 25 * 60 * 60 * 1_000),
    ).toBeNull();
    // 10m in the past relative to issuedAt (future skew > 5m) -> rejected
    expect(
      verifyCheckoutSessionCookie(signed, TEST_HMAC_SECRET, issuedAt - 10 * 60 * 1_000),
    ).toBeNull();
    // Within 24h -> accepted
    expect(
      verifyCheckoutSessionCookie(signed, TEST_HMAC_SECRET, issuedAt + 23 * 60 * 60 * 1_000),
    ).not.toBeNull();

    const { repository } = createTestRepo();
    const checkoutOrders = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore: createInMemoryRateLimitStore(),
      paymentProvider: makeMockPaymentProvider(),
    });
    vi.spyOn(containerMod, 'getContainer').mockReturnValue({
      checkoutOrders,
    } as unknown as containerMod.AppContainer);

    const badReleaseRes = await releaseDraftPost(
      new NextRequest('http://localhost/api/checkout/release-draft', {
        method: 'POST',
        headers: {
          cookie: `${CHECKOUT_SESSION_COOKIE_NAME}=tampered.0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef`,
        },
      }),
    );
    expect(badReleaseRes.status).toBe(401);
    expect(badReleaseRes.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('reuses checkout_session cookie on retry (releasing prior intent & canceling superseded PaymentIntent), handles <50 cents, rateLimitStore throw, and attachPaymentIntent throw compensation', async () => {
    // 1. Cookie reuse on retry -> prior intent RELEASED & cancelIntent called on superseded PaymentIntent
    const { repository, intents } = createTestRepo();
    let createSeq = 0;
    const paymentProvider: PaymentProvider = {
      ...makeMockPaymentProvider(),
      createIntent: vi.fn(async () => {
        createSeq += 1;
        return {
          paymentIntentId: `pi_retry_${createSeq}`,
          clientSecret: `pi_retry_${createSeq}_secret`,
          status: 'requires_payment_method' as const,
        };
      }),
    };
    const checkoutOrders = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore: createInMemoryRateLimitStore(),
      paymentProvider,
    });
    vi.spyOn(containerMod, 'getContainer').mockReturnValue({
      checkoutOrders,
    } as unknown as containerMod.AppContainer);

    const firstRes = await initiatePaymentPost(
      new NextRequest('http://localhost/api/checkout/initiate-payment', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.51' },
        body: JSON.stringify(VALID_BODY),
      }),
    );
    expect(firstRes.status).toBe(200);
    const firstCookie = firstRes.cookies.get(CHECKOUT_SESSION_COOKIE_NAME)!.value;

    const retryRes = await initiatePaymentPost(
      new NextRequest('http://localhost/api/checkout/initiate-payment', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-real-ip': '198.51.100.51',
          cookie: `${CHECKOUT_SESSION_COOKIE_NAME}=${firstCookie}`,
        },
        body: JSON.stringify(VALID_BODY),
      }),
    );
    expect(retryRes.status).toBe(200);
    expect(paymentProvider.cancelIntent).toHaveBeenCalledWith('pi_retry_1');
    const allIntents = Array.from(intents.values());
    expect(allIntents[0]?.status).toBe('RELEASED');
    expect(allIntents[1]?.status).toBe('PAYMENT_CREATED');
    expect(allIntents[1]?.paymentIntentId).toBe('pi_retry_2');

    // 2. < 50 cents validation releases reservation without calling Stripe
    const cheapProduct = makeProduct({ priceCents: 40 });
    const cheapZone = makeZones();
    cheapZone[0]!.rates[0]!.priceCents = 0;
    const cheapRepo = createTestRepo(cheapProduct);
    cheapRepo.repository.withTransaction = async (fn) =>
      createTestRepo(cheapProduct).repository.withTransaction(async (innerTx) =>
        fn({
          ...innerTx,
          findActiveShippingZonesWithRates: async () => cheapZone,
          insertCheckoutIntent: async (input) => {
            const id = randomUUID();
            cheapRepo.intents.set(id, {
              ...input,
              id,
              status: 'INITIATED',
              paymentIntentId: null,
              releasedAt: null,
              confirmedAt: null,
            });
            return { id };
          },
        }),
      );
    const cheapProvider = makeMockPaymentProvider();
    const cheapModule = createCheckoutOrdersModule({
      repository: cheapRepo.repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore: createInMemoryRateLimitStore(),
      paymentProvider: cheapProvider,
    });
    const cheapResult = await cheapModule.initiatePayment(
      {
        ...VALID_BODY,
        expectedTotalTtcCents: 40,
      },
      {
        clientIpKey: '198.51.100.52',
        checkoutSessionToken: 'cheap-session-token-0123456789',
      },
    );
    expect(cheapResult.ok).toBe(false);
    if (!cheapResult.ok) {
      expect(cheapResult.code).toBe('VALIDATION_ERROR');
      expect(cheapResult.message).toContain('0,50 €');
    }
    expect(cheapProvider.createIntent).not.toHaveBeenCalled();
    expect(Array.from(cheapRepo.intents.values())[0]?.status).toBe('RELEASED');

    // 3. rateLimitStore throw returns structured INTERNAL_ERROR
    const failingRateLimitModule = createCheckoutOrdersModule({
      repository: createTestRepo().repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore: {
        async consume() {
          throw new Error('PG rate_limits unavailable');
        },
      },
      paymentProvider: makeMockPaymentProvider(),
    });
    const rlErr = await failingRateLimitModule.initiatePayment(VALID_BODY, {
      clientIpKey: '198.51.100.53',
      checkoutSessionToken: 'rl-session-token-0123456789',
    });
    expect(rlErr.ok).toBe(false);
    if (!rlErr.ok) {
      expect(rlErr.code).toBe('INTERNAL_ERROR');
      expect(rlErr.reason).toBe('INTERNAL_ERROR');
    }

    // 4. attachPaymentIntent throw cancels Stripe PaymentIntent and releases DB reservation
    const attachThrowRepo = createTestRepo();
    attachThrowRepo.repository.attachPaymentIntent = async () => {
      throw new Error('DB connection lost');
    };
    const attachThrowProvider = makeMockPaymentProvider();
    const attachThrowModule = createCheckoutOrdersModule({
      repository: attachThrowRepo.repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore: createInMemoryRateLimitStore(),
      paymentProvider: attachThrowProvider,
    });
    const attachErr = await attachThrowModule.initiatePayment(VALID_BODY, {
      clientIpKey: '198.51.100.54',
      checkoutSessionToken: 'attach-session-token-0123456789',
    });
    expect(attachErr.ok).toBe(false);
    if (!attachErr.ok) {
      expect(attachErr.code).toBe('INTERNAL_ERROR');
      expect(attachErr.reason).toBe('INTERNAL_ERROR');
    }
    expect(attachThrowProvider.cancelIntent).toHaveBeenCalledWith('pi_mock_001');
    expect(Array.from(attachThrowRepo.intents.values())[0]?.status).toBe('RELEASED');
  });

  it('getPaymentStatus & GET /api/checkout/status expose isConfirmed and isTerminalFailure accurately across all terminal statuses', async () => {
    const { repository, intents } = createTestRepo();
    const checkoutOrders = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      rateLimitStore: createInMemoryRateLimitStore(),
      paymentProvider: makeMockPaymentProvider(),
    });
    vi.spyOn(containerMod, 'getContainer').mockReturnValue({
      checkoutOrders,
    } as unknown as containerMod.AppContainer);

    const initRes = await initiatePaymentPost(
      new NextRequest('http://localhost/api/checkout/initiate-payment', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '198.51.100.55' },
        body: JSON.stringify(VALID_BODY),
      }),
    );
    const cookieVal = initRes.cookies.get(CHECKOUT_SESSION_COOKIE_NAME)!.value;
    const intent = Array.from(intents.values())[0]!;

    const cases: Array<{
      status: CheckoutIntentStatusRecord['status'];
      isConfirmed: boolean;
      isTerminalFailure: boolean;
    }> = [
      { status: 'CONFIRMED', isConfirmed: true, isTerminalFailure: false },
      { status: 'EXPIRED_RECOVERY_CONFIRMED', isConfirmed: true, isTerminalFailure: false },
      { status: 'EXPIRED', isConfirmed: false, isTerminalFailure: true },
      { status: 'EXPIRED_REFUNDED', isConfirmed: false, isTerminalFailure: true },
      { status: 'OVERSOLD_REFUNDED', isConfirmed: false, isTerminalFailure: true },
      { status: 'RELEASED', isConfirmed: false, isTerminalFailure: true },
    ];

    for (const entry of cases) {
      intent.status = entry.status;
      intent.confirmedAt = entry.isConfirmed ? NOW : null;
      const res = await statusGet(
        new NextRequest('http://localhost/api/checkout/status', {
          headers: {
            cookie: `${CHECKOUT_SESSION_COOKIE_NAME}=${cookieVal}`,
          },
        }),
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.status).toBe(entry.status);
      expect(json.data.isConfirmed).toBe(entry.isConfirmed);
      expect(json.data.isTerminalFailure).toBe(entry.isTerminalFailure);
    }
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
        `CI requires PostgreSQL connectivity when DATABASE_URL is set: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

const pgReachable = await canConnectPg();

describe.skipIf(!pgReachable)(
  'Story 2.3 — PostgreSQL initiatePayment, compensation releaseCheckoutIntentById, status & release-draft',
  () => {
    const runTag = `test23-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const createdProductIds: string[] = [];
    const createdSessionHashes: string[] = [];
    const url = process.env.DATABASE_URL!;
    const pgClient = pgReachable ? postgres(url, { max: 4 }) : null;
    const db = pgClient ? drizzle(pgClient, { schema }) : null;

    afterAll(async () => {
      if (db && createdSessionHashes.length > 0) {
        await db
          .delete(checkoutIntents)
          .where(inArray(checkoutIntents.checkoutSessionTokenHash, createdSessionHashes))
          .catch(() => {});
      }
      if (db && createdProductIds.length > 0) {
        await db
          .delete(products)
          .where(inArray(products.id, createdProductIds))
          .catch(() => {});
      }
      if (pgClient) {
        await pgClient.end().catch(() => {});
      }
    });

    it('persists PAYMENT_CREATED via PostgreSQL, compensates on Stripe error, and releases + cancels PaymentIntent on release-draft', async () => {
      if (!db) {
        throw new Error('PostgreSQL client not initialized');
      }
      const [toulouseZone] = await db
        .select({ id: shippingZones.id })
        .from(shippingZones)
        .where(eq(shippingZones.code, 'LOCAL_TOULOUSE'))
        .limit(1);
      const [toulouseRate] = await db
        .select({ id: shippingRates.id })
        .from(shippingRates)
        .where(eq(shippingRates.zoneId, toulouseZone!.id))
        .limit(1);

      const productId = randomUUID();
      await db.insert(products).values({
        id: productId,
        slug: `${runTag}-prod`,
        sku: `SKU-${runTag}`,
        title: `Parfum PG ${runTag}`,
        description: 'Test PG Story 2.3',
        priceCents: 3500,
        weightGrams: 300,
        shippingFormat: 'STANDARD',
        saleMode: 'CLASSIC',
        stockQuantity: 2,
        preorderQuota: 0,
        preorderSoldCount: 0,
        isActive: true,
      });
      createdProductIds.push(productId);

      const session1 = `pg-session-1-${runTag}`;
      const session2 = `pg-session-2-${runTag}`;
      createdSessionHashes.push(sha256Hex(session1), sha256Hex(session2));

      const failingProvider: PaymentProvider = {
        ...makeMockPaymentProvider(),
        createIntent: vi.fn(async () => {
          throw new Error('Stripe network failure');
        }),
      };

      const failingModule = createCheckoutOrdersModule({
        repository: createPgCheckoutRepository(),
        getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
        rateLimitStore: createPgRateLimitStore(),
        paymentProvider: failingProvider,
      });

      const baseInput = {
        items: [{ productId, quantity: 1 }],
        promoCode: null,
        expectedTotalTtcCents: 3500,
        cgvAccepted: true,
        customer: {
          email: 'pg@exemple.fr',
          firstName: 'Claire',
          lastName: 'Test',
          addressLine1: '1 rue Alsace',
          postalCode: '31000',
          city: 'Toulouse',
          countryCode: 'FR',
          billingSameAsShipping: true,
        },
        shipping: {
          selectedZoneCode: 'LOCAL_TOULOUSE' as const,
          selectedRateId: toulouseRate!.id,
          selectedCarrierMethod: 'LOCAL_PICKUP' as const,
          relayPointName: null,
        },
      };

      // 1. Stripe failure -> immediate DB compensation (stock_reservations RELEASED)
      const failRes = await failingModule.initiatePayment(baseInput, {
        clientIpKey: `pg-ip-${runTag}`,
        checkoutSessionToken: session1,
      });
      expect(failRes.ok).toBe(false);
      if (!failRes.ok) {
        expect(failRes.reason).toBe('PAYMENT_GATEWAY_ERROR');
      }
      const [intent1] = await db
        .select()
        .from(checkoutIntents)
        .where(eq(checkoutIntents.checkoutSessionTokenHash, sha256Hex(session1)));
      expect(intent1?.status).toBe('RELEASED');

      const [res1] = await db
        .select()
        .from(stockReservations)
        .where(eq(stockReservations.checkoutIntentId, intent1!.id));
      expect(res1?.status).toBe('RELEASED');

      // 2. Nominal initiation -> PAYMENT_CREATED -> status lookup -> releaseDraft cancels PaymentIntent
      const okProvider = makeMockPaymentProvider();
      const okModule = createCheckoutOrdersModule({
        repository: createPgCheckoutRepository(),
        getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
        rateLimitStore: createPgRateLimitStore(),
        paymentProvider: okProvider,
      });

      const okRes = await okModule.initiatePayment(baseInput, {
        clientIpKey: `pg-ip-${runTag}`,
        checkoutSessionToken: session2,
      });
      expect(okRes.ok).toBe(true);
      if (!okRes.ok) {
        return;
      }

      const statusRes = await okModule.getPaymentStatus({
        checkoutSessionToken: session2,
        checkoutIntentId: okRes.data.checkoutIntentId,
      });
      expect(statusRes.ok).toBe(true);
      if (statusRes.ok) {
        expect(statusRes.data.status).toBe('PAYMENT_CREATED');
        expect(statusRes.data.totalTtcCents).toBe(3500);
      }

      const releaseRes = await okModule.releaseCheckoutDraft({
        checkoutSessionToken: session2,
      });
      expect(releaseRes.ok).toBe(true);
      if (releaseRes.ok) {
        expect(releaseRes.data.releasedIntentsCount).toBe(1);
        expect(releaseRes.data.releasedReservationsCount).toBe(1);
      }
      expect(okProvider.cancelIntent).toHaveBeenCalledWith('pi_mock_001');
    });
  },
);

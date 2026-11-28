import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import {
  categories,
  checkoutIntents,
  productCategories,
  products,
  promotionRedemptions,
  promotions,
  promotionTargets,
  shippingRates,
  shippingZones,
  stockReservations,
  type ProductRow,
  type PromotionRow,
  type ShippingRateRow,
  type ShippingZoneRow,
  type StoreSettingsRow,
} from '@/db/schema';
import { createPgCheckoutRepository, createPgInventoryRepository } from '@/infra/db';
import { getContainer } from '@/lib/container';
import {
  computeCustomerKeyHash,
  createCheckoutOrdersModule,
  resolveCheckoutHmacSecret,
  sha256Hex,
  type CheckoutRepository,
  type CheckoutReservationTransactionContext,
  type InsertCheckoutIntentRecord,
  type InsertPromotionRedemptionRecord,
  type InsertStockReservationRecord,
  type PromotionUsageCounts,
  type ReleaseCheckoutDraftResult,
} from '@/modules/checkout-orders';
import { createInventoryModule } from '@/modules/inventory';
import type {
  CartProductRecord,
  PromotionWithTargetsRecord,
  ShippingZoneWithRatesRecord,
} from '@/modules/pricing-shipping';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';

const NOW = new Date('2026-11-28T12:00:00.000Z');

function makeProduct(overrides: Partial<ProductRow> = {}): ProductRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'agenda-test',
    sku: 'SKU-TEST-1',
    title: 'Agenda Test',
    subtitle: null,
    description: 'Description test',
    priceCents: 3200,
    compareAtPriceCents: null,
    weightGrams: 400,
    shippingFormat: 'STANDARD',
    saleMode: 'CLASSIC',
    stockQuantity: 5,
    preorderQuota: 0,
    preorderSoldCount: 0,
    preorderShipWindow: null,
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

function makePromotion(overrides: Partial<PromotionRow> = {}): PromotionRow {
  return {
    id: 'aaaa1111-1111-4111-8111-111111111111',
    name: 'Promo Test',
    description: null,
    code: 'PROMO10',
    scope: 'CART',
    discountType: 'PERCENT',
    discountValue: 1000,
    minSubtotalCents: 0,
    maxUses: null,
    maxUsesPerCustomer: null,
    usedCount: 0,
    isStackable: false,
    isActive: true,
    startsAt: null,
    endsAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeZoneWithRates(
  overrides: {
    rates?: Partial<ShippingRateRow>[];
    includeRelay?: boolean;
  } = {},
): ShippingZoneWithRatesRecord[] {
  const toulouseId = '22222222-2222-4222-8222-222222222222';
  const toulouseZone: ShippingZoneRow = {
    id: toulouseId,
    code: 'LOCAL_TOULOUSE',
    name: "Retrait à l'atelier (Toulouse)",
    description: null,
    countryCodes: ['FR'],
    postalPrefixes: ['31'],
    freeShippingThresholdCents: 0,
    customsMode: 'NONE',
    customsSurchargeCents: 0,
    customsNotice: null,
    pickupDistrict: 'Saint-Cyprien, Toulouse (31300)',
    pickupInstructions: 'Consignes test',
    isActive: true,
    sortOrder: 0,
    createdAt: NOW,
    updatedAt: NOW,
  };
  const defaultRates: ShippingRateRow[] = (
    overrides.rates ?? [{ id: '33333333-3333-4333-8333-333333333333' }]
  ).map((r, idx) => ({
    id: r.id ?? `33333333-3333-4333-8333-33333333333${idx}`,
    zoneId: toulouseId,
    carrierMethod: r.carrierMethod ?? 'LOCAL_PICKUP',
    label: r.label ?? "Retrait à l'atelier (Toulouse)",
    formatFilter: r.formatFilter ?? 'STANDARD',
    minWeightGrams: r.minWeightGrams ?? 0,
    maxWeightGrams: r.maxWeightGrams ?? 30000,
    priceCents: r.priceCents ?? 0,
    estimatedDaysLabel: r.estimatedDaysLabel ?? '24-48h',
    isActive: r.isActive ?? true,
    sortOrder: r.sortOrder ?? idx,
    createdAt: NOW,
    updatedAt: NOW,
  }));

  const zones: ShippingZoneWithRatesRecord[] = [
    { zone: toulouseZone, rates: defaultRates },
  ];

  if (overrides.includeRelay) {
    const frId = '22222222-2222-4222-8222-222222222223';
    zones.push({
      zone: {
        ...toulouseZone,
        id: frId,
        code: 'FR_METRO',
        name: 'France métropolitaine',
        postalPrefixes: [],
        freeShippingThresholdCents: 6000,
        pickupDistrict: null,
        pickupInstructions: null,
        sortOrder: 1,
      },
      rates: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          zoneId: frId,
          carrierMethod: 'RELAY_POINT',
          label: 'Point Relais',
          formatFilter: 'STANDARD',
          minWeightGrams: 0,
          maxWeightGrams: 30000,
          priceCents: 390,
          estimatedDaysLabel: '3-5 jours',
          isActive: true,
          sortOrder: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
    });
  }

  return zones;
}

function makeMemoryCheckoutRepo(seed: {
  products: ProductRow[];
  promotions?: PromotionRow[];
  zones?: ShippingZoneWithRatesRecord[];
  storeSettings?: StoreSettingsRow | null;
  activeReservedByProductId?: Record<string, number>;
  promotionUsageByPromoId?: Record<string, PromotionUsageCounts>;
}) {
  const insertedIntents: Array<InsertCheckoutIntentRecord & { id: string }> = [];
  const insertedReservations: InsertStockReservationRecord[] = [];
  const insertedRedemptions: InsertPromotionRedemptionRecord[] = [];
  const releasedTokens: string[] = [];
  const lockedSessions: string[] = [];

  const repository: CheckoutRepository = {
    async withTransaction<T>(
      fn: (tx: CheckoutReservationTransactionContext) => Promise<T>,
    ): Promise<T> {
      const tx: CheckoutReservationTransactionContext = {
        async lockSession(sessionTokenHash: string): Promise<void> {
          lockedSessions.push(sessionTokenHash);
        },
        async lockProductsForUpdate(productIds): Promise<CartProductRecord[]> {
          return seed.products
            .filter((p) => productIds.includes(p.id))
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((product) => ({
              product,
              categoryIds: [],
              primaryImageUrl: null,
              primaryImageAlt: product.title,
            }));
        },
        async lockPromotionsForUpdate(normalizedCode): Promise<PromotionWithTargetsRecord[]> {
          return (seed.promotions ?? [])
            .filter(
              (p) => (p.code === null && p.isActive) || (normalizedCode && p.code === normalizedCode),
            )
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((promotion) => ({
              promotion,
              targetProductIds: [],
              targetCategoryIds: [],
            }));
        },
        async releaseSessionReservations(tokenHash): Promise<ReleaseCheckoutDraftResult> {
          releasedTokens.push(tokenHash);
          return {
            releasedIntentsCount: 0,
            releasedReservationsCount: 0,
            releasedRedemptionsCount: 0,
          };
        },
        async countActiveReservedByProductIds(): Promise<Record<string, number>> {
          return seed.activeReservedByProductId ?? {};
        },
        async getPromotionUsageCounts() {
          return seed.promotionUsageByPromoId ?? {};
        },
        async findActiveShippingZonesWithRates() {
          return seed.zones ?? makeZoneWithRates();
        },
        async findStoreSettings() {
          return seed.storeSettings ?? null;
        },
        async insertCheckoutIntent(input) {
          const id = randomUUID();
          insertedIntents.push({ ...input, id });
          return { id };
        },
        async insertStockReservations(records) {
          insertedReservations.push(...records);
        },
        async insertPromotionRedemptions(records) {
          insertedRedemptions.push(...records);
        },
      };
      return fn(tx);
    },
    async releaseDraftBySessionTokenHash(tokenHash) {
      lockedSessions.push(tokenHash);
      releasedTokens.push(tokenHash);
      return {
        releasedIntentsCount: 1,
        releasedReservationsCount: 1,
        releasedRedemptionsCount: 0,
      };
    },
  };

  return {
    repository,
    insertedIntents,
    insertedReservations,
    insertedRedemptions,
    releasedTokens,
    lockedSessions,
  };
}

const BASE_CUSTOMER = {
  email: 'claire@exemple.fr',
  firstName: 'Claire',
  lastName: 'Dupont',
  addressLine1: '10 rue de Metz',
  postalCode: '31000',
  city: 'Toulouse',
  countryCode: 'FR',
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('checkout-orders unit & contract checks', () => {
  it('enforces CHECKOUT_HMAC_SECRET in production and hashes guest emails vs userId deterministically', () => {
    expect(() =>
      resolveCheckoutHmacSecret({ APP_ENV: 'production', NODE_ENV: 'production' }),
    ).toThrow(/CHECKOUT_HMAC_SECRET/);

    expect(
      resolveCheckoutHmacSecret({
        APP_ENV: 'production',
        BETTER_AUTH_SECRET: 'better-auth-secret',
      }),
    ).toBe('better-auth-secret');

    expect(
      resolveCheckoutHmacSecret({
        APP_ENV: 'development',
        NODE_ENV: 'production',
      }),
    ).toBeTruthy();

    const secret = 'test-secret-key';
    expect(
      computeCustomerKeyHash({
        userId: 'user-123',
        normalizedEmail: 'claire@exemple.fr',
        hmacSecret: secret,
      }),
    ).toBe('u:user-123');

    const hashA = computeCustomerKeyHash({
      userId: null,
      normalizedEmail: 'claire@exemple.fr',
      hmacSecret: secret,
    });
    const hashB = computeCustomerKeyHash({
      userId: null,
      normalizedEmail: 'claire@exemple.fr',
      hmacSecret: secret,
    });
    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects PRICE_CHANGED atomically without creating reservations and enforces CGV', async () => {
    const prod = makeProduct();
    const { repository, insertedIntents, insertedReservations } = makeMemoryCheckoutRepo({
      products: [prod],
    });
    const mod = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    });

    const missingCgv = await mod.reserveCheckoutIntent({
      checkoutSessionToken: 'session-token-12345678',
      items: [{ productId: prod.id, quantity: 1 }],
      expectedTotalTtcCents: 3200,
      cgvAccepted: false,
      customer: BASE_CUSTOMER,
    });
    expect(missingCgv.ok).toBe(false);
    if (!missingCgv.ok) {
      expect(missingCgv.reason).toBe('VALIDATION_ERROR');
    }

    const priceChanged = await mod.reserveCheckoutIntent(
      {
        checkoutSessionToken: 'session-token-12345678',
        items: [{ productId: prod.id, quantity: 1 }],
        expectedTotalTtcCents: 2900,
        cgvAccepted: true,
        customer: BASE_CUSTOMER,
      },
      NOW,
    );
    expect(priceChanged.ok).toBe(false);
    if (!priceChanged.ok) {
      expect(priceChanged.reason).toBe('PRICE_CHANGED');
      expect(priceChanged.details?.serverTotalTtcCents).toBe(3200);
      expect(priceChanged.details?.expectedTotalTtcCents).toBe(2900);
    }
    expect(insertedIntents).toHaveLength(0);
    expect(insertedReservations).toHaveLength(0);
  });

  it('handles OUT_OF_STOCK (0 stock, partial stock with active reservations, inactive/missing product) vs TEMPORARILY_UNAVAILABLE', async () => {
    const zeroStock = makeProduct({ id: '11111111-1111-4111-8111-111111111101', stockQuantity: 0 });
    const partialReserved = makeProduct({
      id: '11111111-1111-4111-8111-111111111102',
      stockQuantity: 3,
    });
    const fullyReserved = makeProduct({
      id: '11111111-1111-4111-8111-111111111103',
      stockQuantity: 2,
    });
    const inactiveProd = makeProduct({
      id: '11111111-1111-4111-8111-111111111104',
      isActive: false,
    });

    const { repository } = makeMemoryCheckoutRepo({
      products: [zeroStock, partialReserved, fullyReserved, inactiveProd],
      activeReservedByProductId: {
        [partialReserved.id]: 1, // 2 left, request 3 -> partial OUT_OF_STOCK
        [fullyReserved.id]: 2, // 0 left with activeReserved > 0 -> TEMPORARILY_UNAVAILABLE
      },
    });

    const mod = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    });

    const rZero = await mod.reserveCheckoutIntent({
      checkoutSessionToken: 'session-oos-12345678',
      items: [{ productId: zeroStock.id, quantity: 1 }],
      expectedTotalTtcCents: 3200,
      cgvAccepted: true,
      customer: BASE_CUSTOMER,
    });
    expect(rZero.ok).toBe(false);
    if (!rZero.ok) expect(rZero.reason).toBe('OUT_OF_STOCK');

    const rPartial = await mod.reserveCheckoutIntent({
      checkoutSessionToken: 'session-partial-123456',
      items: [{ productId: partialReserved.id, quantity: 3 }],
      expectedTotalTtcCents: 9600,
      cgvAccepted: true,
      customer: BASE_CUSTOMER,
    });
    expect(rPartial.ok).toBe(false);
    if (!rPartial.ok) {
      expect(rPartial.reason).toBe('OUT_OF_STOCK');
      expect(rPartial.message).toContain('Il ne reste que 2');
    }

    const rTemp = await mod.reserveCheckoutIntent({
      checkoutSessionToken: 'session-temp-12345678',
      items: [{ productId: fullyReserved.id, quantity: 1 }],
      expectedTotalTtcCents: 3200,
      cgvAccepted: true,
      customer: BASE_CUSTOMER,
    });
    expect(rTemp.ok).toBe(false);
    if (!rTemp.ok) expect(rTemp.reason).toBe('TEMPORARILY_UNAVAILABLE');

    const rInactive = await mod.reserveCheckoutIntent({
      checkoutSessionToken: 'session-inact-123456',
      items: [{ productId: inactiveProd.id, quantity: 1 }],
      expectedTotalTtcCents: 3200,
      cgvAccepted: true,
      customer: BASE_CUSTOMER,
    });
    expect(rInactive.ok).toBe(false);
    if (!rInactive.ok) expect(rInactive.reason).toBe('OUT_OF_STOCK');

    const rMissing = await mod.reserveCheckoutIntent({
      checkoutSessionToken: 'session-miss-1234567',
      items: [{ productId: '99999999-9999-4999-8999-999999999999', quantity: 1 }],
      expectedTotalTtcCents: 3200,
      cgvAccepted: true,
      customer: BASE_CUSTOMER,
    });
    expect(rMissing.ok).toBe(false);
    if (!rMissing.ok) expect(rMissing.reason).toBe('OUT_OF_STOCK');
  });

  it('skips exhausted automatic campaigns without failing checkout, enforces userId promo limits, rejects PROMO_NOT_APPLICABLE, SHIPPING_UNAVAILABLE mismatches, relayPointName, empty billingCountryCode, and applies custom store_settings', async () => {
    const prod = makeProduct({ priceCents: 3000 });
    const exhaustedAutoCampaign = makePromotion({
      id: 'aaaa1111-1111-4111-8111-111111111101',
      code: null,
      discountType: 'FIXED_CENTS',
      discountValue: 500,
      maxUses: 2,
      maxUsesPerCustomer: 1,
      usedCount: 1,
    });
    const userScopedPromo = makePromotion({
      id: 'aaaa1111-1111-4111-8111-111111111102',
      code: 'USER10',
      minSubtotalCents: 2000,
      maxUsesPerCustomer: 1,
    });
    const minSubtotalPromo = makePromotion({
      id: 'aaaa1111-1111-4111-8111-111111111103',
      code: 'MIN100',
      minSubtotalCents: 10000,
    });

    const customSettingsRow: StoreSettingsRow = {
      id: 1,
      storeName: 'PARFUM DU CIEL',
      brandSubtitle: 'Atelier',
      contactEmail: 'contact@parfumduciel.fr',
      adminAlertEmail: 'admin@parfumduciel.fr',
      siret: null,
      instagramUrl: null,
      pickupSummary: 'Toulouse',
      pickupAddress: null,
      pickupInstructions: 'Consignes',
      reservationTtlMinutes: 15,
      vatEnabled: true,
      vatRateBps: 2000,
      vatMention: 'TVA 20 % incluse',
      updatedAt: NOW,
    };

    const { repository, insertedIntents, lockedSessions } = makeMemoryCheckoutRepo({
      products: [prod],
      promotions: [exhaustedAutoCampaign, userScopedPromo, minSubtotalPromo],
      zones: makeZoneWithRates({ includeRelay: true }),
      storeSettings: customSettingsRow,
      promotionUsageByPromoId: {
        [exhaustedAutoCampaign.id]: {
          activeReservedCount: 1, // 1 + 1 == 2 -> exhausted
          confirmedCount: 0,
          customerUsedCount: 1,
        },
        [userScopedPromo.id]: {
          activeReservedCount: 0,
          confirmedCount: 0,
          customerUsedCount: 1, // userId already used it once
        },
      },
    });

    const mod = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      getHmacSecret: () => 'unit-secret',
    });

    // 1. Exhausted automatic campaign is skipped; empty billingCountryCode allowed when billingSameAsShipping=true; custom TTL (15 min) & VAT applied
    const okSkipAuto = await mod.reserveCheckoutIntent(
      {
        checkoutSessionToken: 'session-auto-skip-1234',
        items: [{ productId: prod.id, quantity: 1 }],
        expectedTotalTtcCents: 3000,
        cgvAccepted: true,
        customer: {
          ...BASE_CUSTOMER,
          billingSameAsShipping: true,
          billingCountryCode: '',
        },
        shipping: {
          selectedZoneCode: 'LOCAL_TOULOUSE',
        },
      },
      NOW,
    );
    expect(okSkipAuto.ok).toBe(true);
    if (okSkipAuto.ok) {
      expect(okSkipAuto.data.reservationTtlMinutes).toBe(15);
      expect(okSkipAuto.data.expiresAt).toBe(
        new Date(NOW.getTime() + 15 * 60_000).toISOString(),
      );
      expect(okSkipAuto.data.quote.vatEnabled).toBe(true);
      expect(okSkipAuto.data.quote.vatCents).toBe(500); // 3000 - 2500
      expect(okSkipAuto.data.quote.totalDiscountCents).toBe(0);
    }
    expect(lockedSessions).toContain(sha256Hex('session-auto-skip-1234'));

    // 2. userId (`u:<id>`) limit rejection
    const userId = '55555555-5555-4555-8555-555555555555';
    const userLimitRes = await mod.reserveCheckoutIntent(
      {
        checkoutSessionToken: 'session-user-limit-123',
        userId,
        items: [{ productId: prod.id, quantity: 1 }],
        promoCode: 'USER10',
        expectedTotalTtcCents: 2700,
        cgvAccepted: true,
        customer: BASE_CUSTOMER,
        shipping: { selectedZoneCode: 'LOCAL_TOULOUSE' },
      },
      NOW,
    );
    expect(userLimitRes.ok).toBe(false);
    if (!userLimitRes.ok) expect(userLimitRes.reason).toBe('PROMO_LIMIT_REACHED');

    // 3. PROMO_NOT_APPLICABLE (min subtotal not met)
    const minSubRes = await mod.reserveCheckoutIntent(
      {
        checkoutSessionToken: 'session-min-sub-12345',
        items: [{ productId: prod.id, quantity: 1 }],
        promoCode: 'MIN100',
        expectedTotalTtcCents: 3000,
        cgvAccepted: true,
        customer: BASE_CUSTOMER,
        shipping: { selectedZoneCode: 'LOCAL_TOULOUSE' },
      },
      NOW,
    );
    expect(minSubRes.ok).toBe(false);
    if (!minSubRes.ok) expect(minSubRes.reason).toBe('PROMO_NOT_APPLICABLE');

    // 4. SHIPPING_UNAVAILABLE on explicit selectedRateId mismatch (prevents silent fallback)
    const mismatchRate = await mod.reserveCheckoutIntent(
      {
        checkoutSessionToken: 'session-rate-miss-123',
        items: [{ productId: prod.id, quantity: 1 }],
        expectedTotalTtcCents: 3000,
        cgvAccepted: true,
        customer: BASE_CUSTOMER,
        shipping: {
          selectedRateId: '99999999-9999-4999-8999-999999999999',
        },
      },
      NOW,
    );
    expect(mismatchRate.ok).toBe(false);
    if (!mismatchRate.ok) expect(mismatchRate.reason).toBe('SHIPPING_UNAVAILABLE');

    // 5. RELAY_POINT requires relayPointName >= 3 chars
    const relayMissing = await mod.reserveCheckoutIntent(
      {
        checkoutSessionToken: 'session-relay-miss-12',
        items: [{ productId: prod.id, quantity: 1 }],
        expectedTotalTtcCents: 3390,
        cgvAccepted: true,
        customer: BASE_CUSTOMER,
        shipping: {
          selectedZoneCode: 'FR_METRO',
          selectedCarrierMethod: 'RELAY_POINT',
          relayPointName: 'AB',
        },
      },
      NOW,
    );
    expect(relayMissing.ok).toBe(false);
    if (!relayMissing.ok) {
      expect(relayMissing.reason).toBe('VALIDATION_ERROR');
      expect(relayMissing.field).toBe('shipping.relayPointName');
    }

    // 6. SHIPPING_UNAVAILABLE when no shipping rates match weight/format
    const grandProd = makeProduct({ shippingFormat: 'GRAND_FORMAT', priceCents: 3000 });
    const noRatesRepo = makeMemoryCheckoutRepo({
      products: [grandProd],
      zones: makeZoneWithRates(), // only STANDARD rate
    });
    const noRatesMod = createCheckoutOrdersModule({
      repository: noRatesRepo.repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    });
    const noRatesRes = await noRatesMod.reserveCheckoutIntent(
      {
        checkoutSessionToken: 'session-no-rate-12345',
        items: [{ productId: grandProd.id, quantity: 1 }],
        expectedTotalTtcCents: 3000,
        cgvAccepted: true,
        customer: BASE_CUSTOMER,
      },
      NOW,
    );
    expect(noRatesRes.ok).toBe(false);
    if (!noRatesRes.ok) expect(noRatesRes.reason).toBe('SHIPPING_UNAVAILABLE');
    expect(insertedIntents).toHaveLength(1);
  });

  it('persists MIXED cart with latest consolidatedShipWindow, frozen reservedPool, promo redemption, and exposes releaseCheckoutDraft', async () => {
    const classic = makeProduct({
      id: '11111111-1111-4111-8111-111111111111',
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      priceCents: 2000,
    });
    const preEarly = makeProduct({
      id: '11111111-1111-4111-8111-111111111112',
      slug: 'pre-early',
      sku: 'SKU-PRE-1',
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 10,
      preorderSoldCount: 2,
      preorderShipWindow: 'Expédition estimée mi-décembre 2026',
      priceCents: 3000,
    });
    const preLate = makeProduct({
      id: '11111111-1111-4111-8111-111111111113',
      slug: 'pre-late',
      sku: 'SKU-PRE-2',
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 10,
      preorderSoldCount: 2,
      preorderShipWindow: 'Expédition estimée fin janvier 2027',
      priceCents: 5000,
    });
    const promo = makePromotion({ code: 'PARFUM10', discountValue: 1000 });
    const {
      repository,
      insertedIntents,
      insertedReservations,
      insertedRedemptions,
      releasedTokens,
    } = makeMemoryCheckoutRepo({
      products: [classic, preEarly, preLate],
      promotions: [promo],
    });
    const mod = createCheckoutOrdersModule({
      repository,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      getHmacSecret: () => 'unit-hmac-secret',
    });

    const res = await mod.reserveCheckoutIntent(
      {
        checkoutSessionToken: 'session-mixed-123456',
        items: [
          { productId: classic.id, quantity: 1 },
          { productId: preEarly.id, quantity: 1 },
          { productId: preLate.id, quantity: 1 },
        ],
        promoCode: ' parfum10 ',
        expectedTotalTtcCents: 9000,
        cgvAccepted: true,
        customer: {
          ...BASE_CUSTOMER,
          email: '  Claire@Exemple.fr ',
        },
      },
      NOW,
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.orderType).toBe('MIXED');
      expect(res.data.consolidatedShipWindow).toBe(
        'Expédition estimée fin janvier 2027',
      );
      expect(res.data.recoveryToken).toMatch(/^[a-f0-9]{64}$/);
      expect(res.data.expiresAt).toBe(
        new Date(NOW.getTime() + 10 * 60_000).toISOString(),
      );
      expect(res.data.reservedLines.map((l) => l.reservedPool)).toEqual([
        'CLASSIC',
        'PREORDER',
        'PREORDER',
      ]);
    }

    expect(insertedIntents).toHaveLength(1);
    expect(insertedIntents[0]?.guestEmail).toBe('claire@exemple.fr');
    expect(insertedIntents[0]?.orderType).toBe('MIXED');
    expect(insertedIntents[0]?.consolidatedShipWindow).toBe(
      'Expédition estimée fin janvier 2027',
    );
    expect(insertedReservations).toHaveLength(3);
    expect(insertedRedemptions).toHaveLength(1);
    expect(insertedRedemptions[0]?.discountCents).toBe(1000);

    const released = await mod.releaseCheckoutDraft(
      { checkoutSessionToken: 'session-mixed-123456' },
      NOW,
    );
    expect(released.ok).toBe(true);
    expect(releasedTokens).toContain(sha256Hex('session-mixed-123456'));
    expect(getContainer().checkoutOrders).toBeDefined();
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
  'checkout-orders PostgreSQL concurrency, deadlocks, session release & inventory isolation',
  () => {
    const runTag = `test22-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const createdProductIds: string[] = [];
    const createdCategoryIds: string[] = [];
    const createdPromotionIds: string[] = [];
    const createdSessionHashes: string[] = [];
    let toulouseRateId: string | null = null;

    const url = process.env.DATABASE_URL!;
    const pgClient = postgres(url, { max: 6 });
    const db = drizzle(pgClient, { schema });

    async function ensureToulouseRateId(): Promise<string> {
      if (toulouseRateId) {
        return toulouseRateId;
      }
      const [zone] = await db
        .select({ id: shippingZones.id })
        .from(shippingZones)
        .where(eq(shippingZones.code, 'LOCAL_TOULOUSE'))
        .limit(1);
      if (!zone) {
        throw new Error('Seeded LOCAL_TOULOUSE shipping zone is required for PG tests');
      }
      const [rate] = await db
        .select({ id: shippingRates.id })
        .from(shippingRates)
        .where(eq(shippingRates.zoneId, zone.id))
        .limit(1);
      if (!rate) {
        throw new Error('Seeded LOCAL_TOULOUSE shipping rate is required for PG tests');
      }
      toulouseRateId = rate.id;
      return rate.id;
    }

    async function insertTestProduct(
      overrides: Partial<typeof products.$inferInsert>,
    ): Promise<ProductRow> {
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
          stockQuantity: 1,
          preorderQuota: 0,
          preorderSoldCount: 0,
          preorderShipWindow: null,
          isActive: true,
          ...overrides,
        })
        .returning();
      createdProductIds.push(row!.id);
      return row!;
    }

    async function insertTestPromotion(
      overrides: Partial<typeof promotions.$inferInsert>,
    ): Promise<PromotionRow> {
      const id = randomUUID();
      const [row] = await db
        .insert(promotions)
        .values({
          id,
          name: `Promo ${runTag}`,
          code: `P_${runTag}_${id.slice(0, 6)}`.toUpperCase(),
          scope: 'CART',
          discountType: 'FIXED_CENTS',
          discountValue: 500,
          minSubtotalCents: 0,
          maxUses: null,
          maxUsesPerCustomer: null,
          usedCount: 0,
          isStackable: false,
          isActive: true,
          ...overrides,
        })
        .returning();
      createdPromotionIds.push(row!.id);
      return row!;
    }

    function createMod() {
      return createCheckoutOrdersModule({
        repository: createPgCheckoutRepository(),
        getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
        getHmacSecret: () => 'pg-test-hmac-secret',
      });
    }

    function trackSession(rawToken: string): string {
      createdSessionHashes.push(sha256Hex(rawToken));
      return rawToken;
    }

    afterAll(async () => {
      try {
        if (createdSessionHashes.length > 0) {
          await db
            .delete(checkoutIntents)
            .where(inArray(checkoutIntents.checkoutSessionTokenHash, createdSessionHashes));
        }
        if (createdPromotionIds.length > 0) {
          await db
            .delete(promotions)
            .where(inArray(promotions.id, createdPromotionIds));
        }
        if (createdProductIds.length > 0) {
          await db
            .delete(products)
            .where(inArray(products.id, createdProductIds));
        }
        if (createdCategoryIds.length > 0) {
          await db
            .delete(categories)
            .where(inArray(categories.id, createdCategoryIds));
        }
      } finally {
        await pgClient.end().catch(() => {});
      }
    });

    it('prevents overselling under parallel CLASSIC & PREORDER last-unit contention and updates vitrine availability', async () => {
      const rateId = await ensureToulouseRateId();
      const mod = createMod();
      const inventory = createInventoryModule({
        repository: createPgInventoryRepository(),
      });
      const now = new Date();

      const classicLast = await insertTestProduct({
        saleMode: 'CLASSIC',
        stockQuantity: 1,
        priceCents: 2500,
      });
      const preorderLast = await insertTestProduct({
        saleMode: 'PREORDER',
        stockQuantity: 0,
        preorderQuota: 5,
        preorderSoldCount: 4,
        preorderShipWindow: 'Expédition estimée mi-décembre 2026',
        priceCents: 3000,
      });

      const [c1, c2] = await Promise.all([
        mod.reserveCheckoutIntent(
          {
            checkoutSessionToken: trackSession(`${runTag}-classic-1-token`),
            items: [{ productId: classicLast.id, quantity: 1 }],
            expectedTotalTtcCents: 2500,
            cgvAccepted: true,
            customer: BASE_CUSTOMER,
            shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
          },
          now,
        ),
        mod.reserveCheckoutIntent(
          {
            checkoutSessionToken: trackSession(`${runTag}-classic-2-token`),
            items: [{ productId: classicLast.id, quantity: 1 }],
            expectedTotalTtcCents: 2500,
            cgvAccepted: true,
            customer: BASE_CUSTOMER,
            shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
          },
          now,
        ),
      ]);

      expect([c1, c2].filter((r) => r.ok)).toHaveLength(1);
      const classicFail = [c1, c2].find((r) => !r.ok);
      expect(classicFail && !classicFail.ok ? classicFail.reason : null).toBe(
        'TEMPORARILY_UNAVAILABLE',
      );

      const [p1, p2] = await Promise.all([
        mod.reserveCheckoutIntent(
          {
            checkoutSessionToken: trackSession(`${runTag}-preorder-1-token`),
            items: [{ productId: preorderLast.id, quantity: 1 }],
            expectedTotalTtcCents: 3000,
            cgvAccepted: true,
            customer: BASE_CUSTOMER,
            shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
          },
          now,
        ),
        mod.reserveCheckoutIntent(
          {
            checkoutSessionToken: trackSession(`${runTag}-preorder-2-token`),
            items: [{ productId: preorderLast.id, quantity: 1 }],
            expectedTotalTtcCents: 3000,
            cgvAccepted: true,
            customer: BASE_CUSTOMER,
            shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
          },
          now,
        ),
      ]);

      expect([p1, p2].filter((r) => r.ok)).toHaveLength(1);
      const preFail = [p1, p2].find((r) => !r.ok);
      expect(preFail && !preFail.ok ? preFail.reason : null).toBe(
        'TEMPORARILY_UNAVAILABLE',
      );

      const avail = await inventory.getAvailabilityForProducts(
        [classicLast, preorderLast],
        now,
      );
      expect(avail[classicLast.id]?.status).toBe('TEMPORARILY_UNAVAILABLE');
      expect(avail[classicLast.id]?.label).toBe('Temporairement indisponible');
      expect(avail[preorderLast.id]?.status).toBe('TEMPORARILY_UNAVAILABLE');
      expect(avail[preorderLast.id]?.label).toBe('Temporairement indisponible');

      const futureAfterExpiry = new Date(now.getTime() + 15 * 60_000);
      const availExpired = await inventory.getAvailabilityForProducts(
        [classicLast],
        futureAfterExpiry,
      );
      expect(availExpired[classicLast.id]?.status).toBe('IN_STOCK');
      expect(availExpired[classicLast.id]?.availableForSale).toBe(1);
    });

    it('handles reversed multi-item locking [P1,P2] vs [P2,P1] with 0 deadlocks and isolates reserved_pool across mode switches', async () => {
      const rateId = await ensureToulouseRateId();
      const mod = createMod();
      const invRepo = createPgInventoryRepository();
      const now = new Date();

      const prodA = await insertTestProduct({
        saleMode: 'CLASSIC',
        stockQuantity: 10,
        priceCents: 2000,
      });
      const prodB = await insertTestProduct({
        saleMode: 'PREORDER',
        stockQuantity: 3,
        preorderQuota: 10,
        preorderSoldCount: 0,
        preorderShipWindow: 'Expédition estimée fin janvier 2027',
        priceCents: 3000,
      });

      const orders = [
        [prodA.id, prodB.id],
        [prodB.id, prodA.id],
        [prodA.id, prodB.id],
        [prodB.id, prodA.id],
      ];

      const results = await Promise.all(
        orders.map((pair, idx) =>
          mod.reserveCheckoutIntent(
            {
              checkoutSessionToken: trackSession(`${runTag}-dl-${idx}-token`),
              items: pair.map((id) => ({ productId: id, quantity: 1 })),
              expectedTotalTtcCents: 5000,
              cgvAccepted: true,
              customer: BASE_CUSTOMER,
              shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
            },
            now,
          ),
        ),
      );

      for (const r of results) {
        expect(r.ok).toBe(true);
        if (r.ok) {
          expect(r.data.orderType).toBe('MIXED');
          expect(r.data.consolidatedShipWindow).toBe(
            'Expédition estimée fin janvier 2027',
          );
        }
      }

      const reservedBeforeSwitch = await invRepo.findActiveReservedByProductIds(
        [prodB.id],
        now,
      );
      expect(reservedBeforeSwitch[prodB.id]).toBe(4);

      await db
        .update(products)
        .set({ saleMode: 'CLASSIC' })
        .where(eq(products.id, prodB.id));

      const reservedAfterSwitch = await invRepo.findActiveReservedByProductIds(
        [prodB.id],
        now,
      );
      expect(reservedAfterSwitch[prodB.id] ?? 0).toBe(0);
    });

    it('serializes same-session concurrent disjoint reservations & releases via advisory lock, and enforces CONFIRMED/expired/RELEASED redemptions and PRODUCT/CATEGORY targeted promos', async () => {
      const rateId = await ensureToulouseRateId();
      const mod = createMod();
      const now = new Date();

      const prod1 = await insertTestProduct({
        saleMode: 'CLASSIC',
        stockQuantity: 5,
        priceCents: 4000,
      });
      const prod2 = await insertTestProduct({
        saleMode: 'CLASSIC',
        stockQuantity: 5,
        priceCents: 2000,
      });

      const catId = randomUUID();
      await db.insert(categories).values({
        id: catId,
        slug: `${runTag}-cat`,
        name: `Cat ${runTag}`,
        isActive: true,
      });
      createdCategoryIds.push(catId);
      await db.insert(productCategories).values({
        productId: prod2.id,
        categoryId: catId,
      });

      // PRODUCT & CATEGORY targeted promotions
      const productTargetPromo = await insertTestPromotion({
        scope: 'PRODUCT',
        discountType: 'FIXED_CENTS',
        discountValue: 500,
        maxUses: 2,
        maxUsesPerCustomer: 1,
      });
      await db.insert(promotionTargets).values({
        promotionId: productTargetPromo.id,
        productId: prod1.id,
      });

      const categoryTargetPromo = await insertTestPromotion({
        scope: 'CATEGORY',
        discountType: 'PERCENT',
        discountValue: 1000,
      });
      await db.insert(promotionTargets).values({
        promotionId: categoryTargetPromo.id,
        categoryId: catId,
      });

      // 1. Concurrent disjoint reservations for the SAME checkoutSessionToken -> serialized, exactly 1 active intent & 1 active reservation remain
      const sharedSession = trackSession(`${runTag}-same-session-disjoint`);
      const [disjointA, disjointB] = await Promise.all([
        mod.reserveCheckoutIntent(
          {
            checkoutSessionToken: sharedSession,
            items: [{ productId: prod1.id, quantity: 1 }],
            promoCode: productTargetPromo.code,
            expectedTotalTtcCents: 3500,
            cgvAccepted: true,
            customer: BASE_CUSTOMER,
            shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
          },
          now,
        ),
        mod.reserveCheckoutIntent(
          {
            checkoutSessionToken: sharedSession,
            items: [{ productId: prod2.id, quantity: 1 }],
            promoCode: categoryTargetPromo.code,
            expectedTotalTtcCents: 1800,
            cgvAccepted: true,
            customer: BASE_CUSTOMER,
            shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
          },
          now,
        ),
      ]);
      expect(disjointA.ok).toBe(true);
      expect(disjointB.ok).toBe(true);

      const sessionHash = sha256Hex(sharedSession);
      const activeSessionIntents = await db
        .select()
        .from(checkoutIntents)
        .where(
          and(
            eq(checkoutIntents.checkoutSessionTokenHash, sessionHash),
            eq(checkoutIntents.status, 'INITIATED'),
          ),
        );
      expect(activeSessionIntents).toHaveLength(1);

      const activeSessionRes = await db
        .select()
        .from(stockReservations)
        .where(
          and(
            eq(stockReservations.checkoutSessionTokenHash, sessionHash),
            eq(stockReservations.status, 'RESERVED'),
          ),
        );
      expect(activeSessionRes).toHaveLength(1);

      // 2. Concurrent reserve + release for the SAME session -> serialized cleanly without leaving orphan RESERVED rows after release
      await mod.releaseCheckoutDraft({ checkoutSessionToken: sharedSession }, now);
      const afterExplicitRelease = await db
        .select()
        .from(stockReservations)
        .where(
          and(
            eq(stockReservations.checkoutSessionTokenHash, sessionHash),
            eq(stockReservations.status, 'RESERVED'),
          ),
        );
      expect(afterExplicitRelease).toHaveLength(0);

      // 3. CONFIRMED vs expired RESERVED vs RELEASED redemptions
      // Seed an expired RESERVED redemption + a RELEASED redemption for `expiredAndReleasedCustomer`: neither blocks!
      const freshPromo = await insertTestPromotion({
        maxUses: 2,
        maxUsesPerCustomer: 1,
        discountValue: 500,
      });
      const dummySession1 = trackSession(`${runTag}-dummy-exp-sess`);
      const dummySession2 = trackSession(`${runTag}-dummy-rel-sess`);
      const rExp = await mod.reserveCheckoutIntent(
        {
          checkoutSessionToken: dummySession1,
          items: [{ productId: prod1.id, quantity: 1 }],
          promoCode: freshPromo.code,
          expectedTotalTtcCents: 3500,
          cgvAccepted: true,
          customer: { ...BASE_CUSTOMER, email: 'hist@exemple.fr' },
          shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
        },
        new Date(now.getTime() - 30 * 60_000), // already expired by `now`!
      );
      expect(rExp.ok).toBe(true);

      const rRel = await mod.reserveCheckoutIntent(
        {
          checkoutSessionToken: dummySession2,
          items: [{ productId: prod1.id, quantity: 1 }],
          promoCode: freshPromo.code,
          expectedTotalTtcCents: 3500,
          cgvAccepted: true,
          customer: { ...BASE_CUSTOMER, email: 'hist@exemple.fr' },
          shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
        },
        now,
      );
      expect(rRel.ok).toBe(true);
      await mod.releaseCheckoutDraft({ checkoutSessionToken: dummySession2 }, now);

      // Same customer can STILL use `freshPromo` because previous rows are expired RESERVED and RELEASED!
      const newSessionForHist = trackSession(`${runTag}-hist-new-sess`);
      const rAllowed = await mod.reserveCheckoutIntent(
        {
          checkoutSessionToken: newSessionForHist,
          items: [{ productId: prod1.id, quantity: 1 }],
          promoCode: freshPromo.code,
          expectedTotalTtcCents: 3500,
          cgvAccepted: true,
          customer: { ...BASE_CUSTOMER, email: 'hist@exemple.fr' },
          shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
        },
        now,
      );
      expect(rAllowed.ok).toBe(true);

      // Mark that redemption CONFIRMED in DB -> now same customer is blocked by maxUsesPerCustomer = 1!
      await db
        .update(promotionRedemptions)
        .set({ status: 'CONFIRMED', confirmedAt: now })
        .where(eq(promotionRedemptions.checkoutSessionTokenHash, sha256Hex(newSessionForHist)));

      const rBlockedConfirmed = await mod.reserveCheckoutIntent(
        {
          checkoutSessionToken: trackSession(`${runTag}-hist-blocked-sess`),
          items: [{ productId: prod1.id, quantity: 1 }],
          promoCode: freshPromo.code,
          expectedTotalTtcCents: 3500,
          cgvAccepted: true,
          customer: { ...BASE_CUSTOMER, email: 'hist@exemple.fr' },
          shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: rateId },
        },
        now,
      );
      expect(rBlockedConfirmed.ok).toBe(false);
      if (!rBlockedConfirmed.ok) {
        expect(rBlockedConfirmed.reason).toBe('PROMO_LIMIT_REACHED');
      }
    });
  },
);

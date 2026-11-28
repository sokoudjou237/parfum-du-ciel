import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProductRow, ShippingRateRow, ShippingZoneRow } from '@/db/schema';
import { DEFAULT_SHIPPING_ZONES } from '@/db/shipping-defaults';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { buildRateLimitKey } from '@/lib/client-ip';
import {
  computeProductAvailability,
  createInventoryModule,
  type ProductAvailabilityResult,
} from '@/modules/inventory';
import {
  PROMO_RATE_LIMIT_MAX,
  calculateCartPricing,
  calculateCheckoutShipping,
  computeMaxShippingFormat,
  createPricingShippingModule,
  resolveDestinationZoneCode,
  type CartEvaluationResult,
  type CartProductRecord,
  type PricingRepository,
  type ShippingZoneWithRatesRecord,
} from '@/modules/pricing-shipping';
import { DEFAULT_STORE_SETTINGS, type StoreSettings } from '@/modules/settings';
import type {
  RateLimitConsumeInput,
  RateLimitPeekInput,
  RateLimitStore,
} from '@/ports';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

const NOW = new Date('2026-11-28T10:00:00.000Z');

function buildSeededShippingZones(): ShippingZoneWithRatesRecord[] {
  return DEFAULT_SHIPPING_ZONES.map((zoneSeed, zIdx) => {
    const zoneId = `00000000-0000-4000-8000-${String(zIdx + 1).padStart(12, '0')}`;
    const zone: ShippingZoneRow = {
      id: zoneId,
      code: zoneSeed.code,
      name: zoneSeed.name,
      description: zoneSeed.description,
      countryCodes: zoneSeed.countryCodes,
      postalPrefixes: zoneSeed.postalPrefixes,
      freeShippingThresholdCents: zoneSeed.freeShippingThresholdCents,
      customsMode: zoneSeed.customsMode,
      customsSurchargeCents: zoneSeed.customsSurchargeCents,
      customsNotice: zoneSeed.customsNotice,
      pickupDistrict: zoneSeed.pickupDistrict,
      pickupInstructions: zoneSeed.pickupInstructions,
      isActive: zoneSeed.isActive,
      sortOrder: zoneSeed.sortOrder,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const rates: ShippingRateRow[] = zoneSeed.rates.map((rateSeed, rIdx) => ({
      id: `10000000-0000-4000-8000-${String(zIdx * 100 + rIdx + 1).padStart(12, '0')}`,
      zoneId,
      carrierMethod: rateSeed.carrierMethod,
      label: rateSeed.label,
      formatFilter: rateSeed.formatFilter,
      minWeightGrams: rateSeed.minWeightGrams,
      maxWeightGrams: rateSeed.maxWeightGrams,
      priceCents: rateSeed.priceCents,
      estimatedDaysLabel: rateSeed.estimatedDaysLabel,
      isActive: rateSeed.isActive,
      sortOrder: rateSeed.sortOrder,
      createdAt: NOW,
      updatedAt: NOW,
    }));
    return { zone, rates };
  });
}

function makeProduct(overrides: Partial<ProductRow> = {}): ProductRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'agenda-2027-essentiel',
    sku: 'PDC-2027-AG-001',
    title: 'Agenda 2027 — L’Essentiel',
    subtitle: 'Semainier illustré',
    description: 'Description',
    priceCents: 3200,
    compareAtPriceCents: null,
    weightGrams: 420,
    shippingFormat: 'STANDARD',
    saleMode: 'PREORDER',
    stockQuantity: 0,
    preorderQuota: 80,
    preorderSoldCount: 18,
    preorderShipWindow: 'Expédition estimée mi-décembre 2026',
    lowStockThreshold: 5,
    isFeatured: true,
    isActive: true,
    sortOrder: 1,
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function evaluateSimpleCart(
  items: Array<{ product: ProductRow; quantity: number }>,
  storeSettings: StoreSettings = DEFAULT_STORE_SETTINGS,
  promoDiscountCents = 0,
): CartEvaluationResult {
  const productsById = new Map<string, CartProductRecord>();
  const availabilityByProductId: Record<string, ProductAvailabilityResult> = {};

  for (const entry of items) {
    productsById.set(entry.product.id, {
      product: entry.product,
      categoryIds: [],
      primaryImageUrl: null,
      primaryImageAlt: entry.product.title,
    });
    availabilityByProductId[entry.product.id] = computeProductAvailability({
      saleMode: entry.product.saleMode,
      stockQuantity: entry.product.saleMode === 'CLASSIC' ? 50 : 0,
      preorderQuota: entry.product.saleMode === 'PREORDER' ? 50 : 0,
      preorderSoldCount: 0,
      preorderShipWindow: entry.product.preorderShipWindow,
      activeReservedQuantity: 0,
    });
  }

  const promoRecord =
    promoDiscountCents > 0
      ? {
          promotion: {
            id: 'aaaa1111-1111-4111-8111-111111111111',
            name: 'Remise test',
            description: null,
            code: 'TESTPROMO',
            scope: 'CART' as const,
            discountType: 'FIXED_CENTS' as const,
            discountValue: promoDiscountCents,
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
          },
          targetProductIds: [],
          targetCategoryIds: [],
        }
      : null;

  return calculateCartPricing({
    requestedItems: items.map((entry) => ({
      productId: entry.product.id,
      quantity: entry.quantity,
    })),
    productsById,
    availabilityByProductId,
    automaticCampaigns: [],
    promoCandidate: promoRecord,
    requestedPromoCode: promoRecord ? 'TESTPROMO' : null,
    storeSettings,
    now: NOW,
  });
}

function makeMemoryRateLimitStore(): {
  store: RateLimitStore;
  counts: Map<string, number>;
} {
  const counts = new Map<string, number>();
  return {
    counts,
    store: {
      async peek(input: RateLimitPeekInput) {
        const current = counts.get(input.key) ?? 0;
        return {
          allowed: current < input.limit,
          count: current,
        };
      },
      async consume(input: RateLimitConsumeInput) {
        const next = (counts.get(input.key) ?? 0) + 1;
        counts.set(input.key, next);
        const nowMs = (input.now ?? NOW).getTime();
        return {
          allowed: next <= input.limit,
          count: next,
          remaining: Math.max(0, input.limit - next),
          resetAt: new Date(nowMs + input.windowSeconds * 1000),
        };
      },
    },
  };
}

describe('Story 2.1 — Multi-zone shipping calculator & repository', () => {
  it('routes DROM territories (RE/GP/MQ/GF/YT and FR 971-976), FR_METRO, INTL_MAURICE_MADAGASCAR, and INTL_WORLD deterministically', () => {
    const zones = buildSeededShippingZones();

    for (const prefix of ['971', '972', '973', '974', '975', '976']) {
      expect(resolveDestinationZoneCode('FR', `${prefix}00`, zones)).toBe(
        'DROM_971_976',
      );
    }
    for (const dromCountry of ['RE', 'GP', 'MQ', 'GF', 'YT']) {
      expect(resolveDestinationZoneCode(dromCountry, '97400', zones)).toBe(
        'DROM_971_976',
      );
    }

    expect(resolveDestinationZoneCode('FR', '31300', zones)).toBe('FR_METRO');
    expect(resolveDestinationZoneCode('FR', '75001', zones)).toBe('FR_METRO');
    expect(resolveDestinationZoneCode('MU', '11201', zones)).toBe(
      'INTL_MAURICE_MADAGASCAR',
    );
    expect(resolveDestinationZoneCode('MG', '101', zones)).toBe(
      'INTL_MAURICE_MADAGASCAR',
    );
    expect(resolveDestinationZoneCode('BE', '1000', zones)).toBe('INTL_WORLD');
    expect(resolveDestinationZoneCode('CA', 'H2X 1Y4', zones)).toBe('INTL_WORLD');
  });

  it('computes totalWeightGrams = SUM(weight * qty) and maxFormat = MAX(STANDARD < GRAND_FORMAT) and picks exact rate brackets', () => {
    const zones = buildSeededShippingZones();
    const standardItem = makeProduct({
      id: '11111111-1111-4111-8111-111111111111',
      priceCents: 2400,
      weightGrams: 280,
      shippingFormat: 'STANDARD',
    });
    const grandItem = makeProduct({
      id: '22222222-2222-4222-8222-222222222222',
      slug: 'grand-calendrier-mural-2027',
      priceCents: 3600,
      weightGrams: 540,
      shippingFormat: 'GRAND_FORMAT',
    });

    // 1 standard item (280g) -> STANDARD 0..500g FR_METRO Colissimo = 490 cents
    const cartStd = evaluateSimpleCart([{ product: standardItem, quantity: 1 }]);
    expect(computeMaxShippingFormat(cartStd)).toBe('STANDARD');
    const quoteStd = calculateCheckoutShipping({
      cart: cartStd,
      countryCode: 'FR',
      postalCode: '75001',
      zonesWithRates: zones,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(quoteStd.totalWeightGrams).toBe(280);
    expect(quoteStd.maxFormat).toBe('STANDARD');
    expect(quoteStd.selectedOption?.baseShippingCents).toBe(490);
    expect(quoteStd.totalTtcCents).toBe(2400 + 490);

    // 2 standard items (560g) -> STANDARD 501..1000g = 690 cents (total 4800 < 6000 franco)
    const cartTwoStd = evaluateSimpleCart([{ product: standardItem, quantity: 2 }]);
    const quoteTwoStd = calculateCheckoutShipping({
      cart: cartTwoStd,
      countryCode: 'FR',
      postalCode: '75001',
      zonesWithRates: zones,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(quoteTwoStd.totalWeightGrams).toBe(560);
    expect(quoteTwoStd.selectedOption?.baseShippingCents).toBe(690);

    // 1 grand item (540g) -> GRAND_FORMAT 501..1000g FR_METRO = 890 cents
    const cartGrand = evaluateSimpleCart([{ product: grandItem, quantity: 1 }]);
    const quoteGrand = calculateCheckoutShipping({
      cart: cartGrand,
      countryCode: 'FR',
      postalCode: '75001',
      zonesWithRates: zones,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(quoteGrand.maxFormat).toBe('GRAND_FORMAT');
    expect(quoteGrand.totalWeightGrams).toBe(540);
    expect(quoteGrand.selectedOption?.baseShippingCents).toBe(890);

    // Mixed standard + grand (280 + 540 = 820g) -> maxFormat = GRAND_FORMAT, total 6000 >= 6000 franco -> 0,00 €
    const cartMixedFormat = evaluateSimpleCart([
      { product: standardItem, quantity: 1 },
      { product: grandItem, quantity: 1 },
    ]);
    const quoteMixed = calculateCheckoutShipping({
      cart: cartMixedFormat,
      countryCode: 'FR',
      postalCode: '75001',
      zonesWithRates: zones,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(quoteMixed.maxFormat).toBe('GRAND_FORMAT');
    expect(quoteMixed.totalWeightGrams).toBe(820);
    expect(quoteMixed.selectedOption?.isFreeShipping).toBe(true);
    expect(quoteMixed.selectedOption?.shippingTotalCents).toBe(0);
    expect(quoteMixed.totalTtcCents).toBe(6000);
  });

  it('applies franco on discounted subtotal (after promo) and never waives customs_surcharge_cents', () => {
    const zones = buildSeededShippingZones().map((entry) => {
      if (entry.zone.code === 'INTL_MAURICE_MADAGASCAR') {
        return {
          ...entry,
          zone: {
            ...entry.zone,
            freeShippingThresholdCents: 6000,
          },
        };
      }
      return entry;
    });

    const item = makeProduct({
      priceCents: 3200,
      weightGrams: 420,
      shippingFormat: 'STANDARD',
    });

    // 2 * 3200 = 6400, minus 500 promo = 5900 < 6000 -> franco does NOT apply
    const cartBelowFranco = evaluateSimpleCart(
      [{ product: item, quantity: 2 }],
      DEFAULT_STORE_SETTINGS,
      500,
    );
    const quoteBelow = calculateCheckoutShipping({
      cart: cartBelowFranco,
      countryCode: 'FR',
      postalCode: '75001',
      zonesWithRates: zones,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(quoteBelow.discountedSubtotalCents).toBe(5900);
    expect(quoteBelow.selectedOption?.isFreeShipping).toBe(false);
    expect(quoteBelow.shippingTotalCents).toBe(690);

    // 2 * 3200 = 6400 >= 6000 in INTL_MAURICE_MADAGASCAR (SURCHARGE_INCLUDED = 450)
    // Franco waives carrier shipping (0) while keeping customs_surcharge_cents = 450!
    const cartAboveFranco = evaluateSimpleCart([{ product: item, quantity: 2 }]);
    const quoteIntlFranco = calculateCheckoutShipping({
      cart: cartAboveFranco,
      countryCode: 'MU',
      postalCode: '11201',
      zonesWithRates: zones,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(quoteIntlFranco.selectedOption?.isFreeShipping).toBe(true);
    expect(quoteIntlFranco.selectedOption?.effectiveCarrierCents).toBe(0);
    expect(quoteIntlFranco.selectedOption?.customsSurchargeCents).toBe(450);
    expect(quoteIntlFranco.selectedOption?.shippingTotalCents).toBe(450);
    expect(quoteIntlFranco.totalTtcCents).toBe(6400 + 450);
  });

  it('keeps LOCAL_TOULOUSE at 0,00 €, exposes district only (hideCarrierAddress), and remains selectable for DROM destinations', () => {
    const zones = buildSeededShippingZones();
    const item = makeProduct({ priceCents: 3200, weightGrams: 420 });
    const cart = evaluateSimpleCart([{ product: item, quantity: 1 }]);

    const dromQuote = calculateCheckoutShipping({
      cart,
      countryCode: 'FR',
      postalCode: '97400',
      zonesWithRates: zones,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });

    expect(dromQuote.routedZoneCode).toBe('DROM_971_976');
    expect(dromQuote.selectedOption?.zoneCode).toBe('DROM_971_976');
    expect(dromQuote.selectedOption?.customsMode).toBe('AT_ARRIVAL');
    expect(dromQuote.selectedOption?.customsNotice).toContain('octroi de mer');
    expect(
      dromQuote.availableOptions.some((opt) => opt.zoneCode === 'LOCAL_TOULOUSE'),
    ).toBe(true);

    const toulouseQuote = calculateCheckoutShipping({
      cart,
      countryCode: 'FR',
      postalCode: '97400',
      zonesWithRates: zones,
      storeSettings: DEFAULT_STORE_SETTINGS,
      selectedZoneCode: 'LOCAL_TOULOUSE',
      now: NOW,
    });
    expect(toulouseQuote.selectedOption?.zoneCode).toBe('LOCAL_TOULOUSE');
    expect(toulouseQuote.selectedOption?.shippingTotalCents).toBe(0);
    expect(toulouseQuote.selectedOption?.hideCarrierAddress).toBe(true);
    expect(toulouseQuote.selectedOption?.pickupDistrict).toContain('Toulouse');
    expect(toulouseQuote.totalTtcCents).toBe(3200);
  });

  it('omits inactive zones and missing weight tiers with polite notices without silent fallback', () => {
    const zonesWithoutDrom = buildSeededShippingZones().filter(
      (entry) => entry.zone.code !== 'DROM_971_976',
    );
    const heavyItem = makeProduct({
      priceCents: 3200,
      weightGrams: 6000,
    });
    const cart = evaluateSimpleCart([{ product: heavyItem, quantity: 2 }]); // 12000g > 10000g max tier

    // Inactive DROM does not fall back to FR_METRO
    const dromMissing = calculateCheckoutShipping({
      cart: evaluateSimpleCart([{ product: makeProduct(), quantity: 1 }]),
      countryCode: 'FR',
      postalCode: '97400',
      zonesWithRates: zonesWithoutDrom,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(dromMissing.routedZoneCode).toBe('DROM_971_976');
    expect(
      dromMissing.availableOptions.some((opt) => opt.zoneCode === 'FR_METRO'),
    ).toBe(false);
    expect(
      dromMissing.availableOptions.some((opt) => opt.zoneCode === 'DROM_971_976'),
    ).toBe(false);
    expect(dromMissing.unavailableNotices.length).toBeGreaterThan(0);

    // Inactive LOCAL_TOULOUSE omitted + notice, and all zones inactive -> selectedOption = null
    const zonesWithoutToulouse = buildSeededShippingZones().filter(
      (entry) => entry.zone.code !== 'LOCAL_TOULOUSE',
    );
    const toulouseMissing = calculateCheckoutShipping({
      cart: evaluateSimpleCart([{ product: makeProduct(), quantity: 1 }]),
      countryCode: 'FR',
      postalCode: '75001',
      zonesWithRates: zonesWithoutToulouse,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(
      toulouseMissing.availableOptions.some(
        (opt) => opt.zoneCode === 'LOCAL_TOULOUSE',
      ),
    ).toBe(false);
    expect(toulouseMissing.unavailableNotices).toContain(
      "Le retrait à l'atelier (Toulouse) est actuellement indisponible.",
    );

    const allInactive = calculateCheckoutShipping({
      cart: evaluateSimpleCart([{ product: makeProduct(), quantity: 1 }]),
      countryCode: 'FR',
      postalCode: '97400',
      zonesWithRates: [],
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(allInactive.availableOptions).toEqual([]);
    expect(allInactive.selectedOption).toBeNull();

    // Empty string in DROM postalPrefixes does not match FR_METRO 75001
    const zonesWithEmptyPrefix = buildSeededShippingZones().map((entry) =>
      entry.zone.code === 'DROM_971_976'
        ? { ...entry, zone: { ...entry.zone, postalPrefixes: ['', '   '] } }
        : entry,
    );
    expect(resolveDestinationZoneCode('FR', '75001', zonesWithEmptyPrefix)).toBe(
      'FR_METRO',
    );
    expect(resolveDestinationZoneCode('FR', '97400', zonesWithEmptyPrefix)).toBe(
      'DROM_971_976',
    );

    // Excessive weight omits carrier tiers cleanly
    const overweightQuote = calculateCheckoutShipping({
      cart,
      countryCode: 'FR',
      postalCode: '75001',
      zonesWithRates: buildSeededShippingZones(),
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(
      overweightQuote.availableOptions.some((opt) => opt.zoneCode === 'FR_METRO'),
    ).toBe(false);
    expect(overweightQuote.unavailableNotices.length).toBeGreaterThan(0);
  });

  it('extracts reverse VAT (HT + TVA = TTC) when vat_enabled=true and keeps art. 293 B du CGI when disabled', () => {
    const zones = buildSeededShippingZones();
    const item = makeProduct({ priceCents: 3200, weightGrams: 420 });

    const cartNoVat = evaluateSimpleCart([{ product: item, quantity: 1 }]);
    const quoteNoVat = calculateCheckoutShipping({
      cart: cartNoVat,
      countryCode: 'FR',
      postalCode: '75001',
      zonesWithRates: zones,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(quoteNoVat.vatEnabled).toBe(false);
    expect(quoteNoVat.vatCents).toBe(0);
    expect(quoteNoVat.totalHtCents).toBe(quoteNoVat.totalTtcCents);
    expect(quoteNoVat.vatMention).toContain('293 B du CGI');

    const vatSettings: StoreSettings = {
      ...DEFAULT_STORE_SETTINGS,
      vatEnabled: true,
      vatRateBps: 2000,
      vatMention: 'TVA 20 % incluse',
    };
    const cartWithVat = evaluateSimpleCart(
      [{ product: item, quantity: 1 }],
      vatSettings,
    );
    const quoteWithVat = calculateCheckoutShipping({
      cart: cartWithVat,
      countryCode: 'FR',
      postalCode: '75001',
      zonesWithRates: zones,
      storeSettings: vatSettings,
      now: NOW,
    });
    expect(quoteWithVat.vatEnabled).toBe(true);
    expect(quoteWithVat.totalTtcCents).toBe(3690);
    expect(quoteWithVat.totalHtCents + quoteWithVat.vatCents).toBe(
      quoteWithVat.totalTtcCents,
    );
    expect(Number.isInteger(quoteWithVat.totalHtCents)).toBe(true);
    expect(Number.isInteger(quoteWithVat.vatCents)).toBe(true);
  });

  it('validates postal code, reuses promo rate_limits, and exports CACHE_TAGS.SHIPPING', async () => {
    expect(CACHE_TAGS.SHIPPING).toBe('shipping');

    const zones = buildSeededShippingZones();
    const product = makeProduct();
    const { store, counts } = makeMemoryRateLimitStore();

    const repo: PricingRepository = {
      async findActiveProductsByIds(ids) {
        if (!ids.includes(product.id)) return [];
        return [
          {
            product,
            categoryIds: [],
            primaryImageUrl: null,
            primaryImageAlt: product.title,
          },
        ];
      },
      async findActiveAutomaticCampaigns() {
        return [];
      },
      async findPromotionByCode() {
        return null;
      },
      async findActiveShippingZonesWithRates() {
        return zones;
      },
    };

    const getStoreSettingsSpy = vi.fn(async () => DEFAULT_STORE_SETTINGS);

    const mod = createPricingShippingModule({
      repository: repo,
      inventory: createInventoryModule({
        repository: {
          async findActiveReservedByProductIds() {
            return {};
          },
        },
      }),
      rateLimitStore: store,
      getStoreSettings: getStoreSettingsSpy,
    });

    const badPostal = await mod.quoteCheckoutShipping(
      {
        items: [{ productId: product.id, quantity: 1 }],
        countryCode: 'FR',
        postalCode: '974',
      },
      '198.51.100.7',
      NOW,
    );
    expect(badPostal.ok).toBe(false);
    if (!badPostal.ok) {
      expect(badPostal.code).toBe('VALIDATION_ERROR');
      expect(badPostal.field).toBe('postalCode');
    }

    const punctuationPostal = await mod.quoteCheckoutShipping(
      {
        items: [{ productId: product.id, quantity: 1 }],
        countryCode: 'BE',
        postalCode: '--',
      },
      '198.51.100.7',
      NOW,
    );
    expect(punctuationPostal.ok).toBe(false);
    if (!punctuationPostal.ok) {
      expect(punctuationPostal.code).toBe('VALIDATION_ERROR');
      expect(punctuationPostal.field).toBe('postalCode');
    }

    // selectedRateId selection + single getStoreSettings call + stale selection fallback notice
    const frRelayRate = zones
      .find((z) => z.zone.code === 'FR_METRO')!
      .rates.find((r) => r.carrierMethod === 'RELAY_POINT' && r.formatFilter === 'STANDARD')!;
    const selectedByRateId = await mod.quoteCheckoutShipping(
      {
        items: [{ productId: product.id, quantity: 1 }],
        countryCode: 'FR',
        postalCode: '75001',
        selectedRateId: frRelayRate.id,
      },
      '198.51.100.7',
      NOW,
    );
    expect(selectedByRateId.ok).toBe(true);
    if (selectedByRateId.ok) {
      expect(selectedByRateId.data.selectedOption?.rateId).toBe(frRelayRate.id);
      expect(selectedByRateId.data.selectedOption?.carrierMethod).toBe('RELAY_POINT');
      expect(selectedByRateId.data.unavailableNotices).toEqual([]);
    }
    expect(getStoreSettingsSpy).toHaveBeenCalledTimes(1);

    const staleSelection = await mod.quoteCheckoutShipping(
      {
        items: [{ productId: product.id, quantity: 1 }],
        countryCode: 'FR',
        postalCode: '75001',
        selectedRateId: 'non-existent-rate-id',
      },
      '198.51.100.7',
      NOW,
    );
    expect(staleSelection.ok).toBe(true);
    if (staleSelection.ok) {
      expect(staleSelection.data.selectedOption?.rateId).toBe(
        staleSelection.data.availableOptions[0]?.rateId,
      );
      expect(staleSelection.data.unavailableNotices.join(' ')).toContain(
        "L'option de livraison précédente n'est plus disponible",
      );
    }

    for (let i = 0; i < PROMO_RATE_LIMIT_MAX; i += 1) {
      const attempt = await mod.quoteCheckoutShipping(
        {
          items: [{ productId: product.id, quantity: 1 }],
          promoCode: 'INVALIDCODE',
          countryCode: 'FR',
          postalCode: '97400',
        },
        '198.51.100.7',
        NOW,
      );
      expect(attempt.ok).toBe(true);
    }

    expect(counts.get(buildRateLimitKey('promo', '198.51.100.7'))).toBe(
      PROMO_RATE_LIMIT_MAX,
    );

    const blocked = await mod.quoteCheckoutShipping(
      {
        items: [{ productId: product.id, quantity: 1 }],
        promoCode: 'PARFUM10',
        countryCode: 'FR',
        postalCode: '97400',
      },
      '198.51.100.7',
      NOW,
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe('RATE_LIMITED');
    }
  });

  it('reads 5 seeded active shipping zones and rates from PostgreSQL when DATABASE_URL is configured', async () => {
    const dbUrl = process.env.DATABASE_URL?.trim();
    if (!dbUrl) {
      return;
    }

    const { createPgPricingRepository } = await import('@/infra/db');
    const repo = createPgPricingRepository();
    const zones = await repo.findActiveShippingZonesWithRates();
    expect(zones.length).toBeGreaterThanOrEqual(5);
    const codes = zones.map((entry) => entry.zone.code);
    expect(codes).toContain('LOCAL_TOULOUSE');
    expect(codes).toContain('FR_METRO');
    expect(codes).toContain('DROM_971_976');
    expect(codes).toContain('INTL_MAURICE_MADAGASCAR');
    expect(codes).toContain('INTL_WORLD');
    for (const entry of zones) {
      expect(entry.rates.length).toBeGreaterThan(0);
    }
  });
});

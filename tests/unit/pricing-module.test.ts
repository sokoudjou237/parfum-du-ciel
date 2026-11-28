import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROMOTIONS } from '@/db/promotion-defaults';
import type { ProductRow, PromotionRow } from '@/db/schema';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { buildRateLimitKey } from '@/lib/client-ip';
import { createInventoryModule } from '@/modules/inventory';
import {
  PROMO_RATE_LIMIT_MAX,
  calculateCartPricing,
  createPricingShippingModule,
  promotionRowSchema,
  selectLatestShipWindow,
  type CartProductRecord,
  type PricingRepository,
  type PromotionWithTargetsRecord,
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

const NOW = new Date('2026-11-27T12:00:00.000Z');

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

function makePromotion(overrides: Partial<PromotionRow> = {}): PromotionRow {
  return {
    id: 'aaaa1111-1111-4111-8111-111111111111',
    name: 'Bienvenue — 10 %',
    description: null,
    code: 'PARFUM10',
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

function makeMemoryRateLimitStore(): {
  store: RateLimitStore;
  calls: RateLimitConsumeInput[];
  peekCalls: RateLimitPeekInput[];
} {
  const counts = new Map<string, number>();
  const calls: RateLimitConsumeInput[] = [];
  const peekCalls: RateLimitPeekInput[] = [];

  return {
    calls,
    peekCalls,
    store: {
      async peek(input: RateLimitPeekInput) {
        peekCalls.push(input);
        const count = counts.get(input.key) ?? 0;
        return {
          allowed: count < input.limit,
          count,
        };
      },
      async consume(input: RateLimitConsumeInput) {
        calls.push(input);
        const next = (counts.get(input.key) ?? 0) + 1;
        counts.set(input.key, next);
        return {
          allowed: next <= input.limit,
          count: next,
          remaining: Math.max(0, input.limit - next),
          resetAt: new Date(NOW.getTime() + input.windowSeconds * 1000),
        };
      },
    },
  };
}

function makeInventory() {
  return createInventoryModule({
    repository: {
      async findActiveReservedByProductIds() {
        return {};
      },
    },
  });
}

describe('pricing-shipping calculator, promotions, VAT & rate limits', () => {
  it('exposes CACHE_TAGS.PROMOTIONS and seeds only PARFUM10 without automatic campaigns', () => {
    expect(CACHE_TAGS.PROMOTIONS).toBe('promotions');
    expect(DEFAULT_PROMOTIONS).toHaveLength(1);
    const parfum10 = DEFAULT_PROMOTIONS[0]!;
    expect(parfum10.code).toBe('PARFUM10');
    expect(parfum10.scope).toBe('CART');
    expect(parfum10.discountType).toBe('PERCENT');
    expect(parfum10.discountValue).toBe(1000);
    expect(parfum10.isStackable).toBe(false);
    expect(DEFAULT_PROMOTIONS.filter((p) => p.code === null)).toHaveLength(0);
  });

  it('rejects promo codes that are unknown, inactive, not started, expired, exhausted or below min subtotal without changing totals', () => {
    const product = makeProduct({
      id: 'prod-cal',
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
      priceCents: 2400,
    });
    const record: CartProductRecord = {
      product,
      categoryIds: [],
      primaryImageUrl: null,
      primaryImageAlt: product.title,
    };
    const availabilityByProductId = {
      'prod-cal': {
        status: 'IN_STOCK' as const,
        label: 'En stock',
        shipWindow: null,
        grossCapacity: 10,
        activeReserved: 0,
        availableForSale: 10,
        isPurchasable: true,
        ctaLabel: 'Ajouter au panier',
        statusDescription: null,
      },
    };

    const evaluate = (promo: PromotionRow | null, requestedCode: string) =>
      calculateCartPricing({
        requestedItems: [{ productId: 'prod-cal', quantity: 1 }],
        productsById: new Map([['prod-cal', record]]),
        availabilityByProductId,
        automaticCampaigns: [],
        promoCandidate: promo
          ? { promotion: promo, targetProductIds: [], targetCategoryIds: [] }
          : null,
        requestedPromoCode: requestedCode,
        storeSettings: DEFAULT_STORE_SETTINGS,
        now: NOW,
      });

    const cases: Array<[PromotionRow | null, string, string]> = [
      [null, 'INCONNU', 'CODE_INVALID'],
      [makePromotion({ isActive: false }), 'PARFUM10', 'CODE_INACTIVE'],
      [
        makePromotion({ startsAt: new Date('2026-12-01T00:00:00.000Z') }),
        'PARFUM10',
        'CODE_NOT_STARTED',
      ],
      [
        makePromotion({ endsAt: new Date('2026-11-01T00:00:00.000Z') }),
        'PARFUM10',
        'CODE_EXPIRED',
      ],
      [makePromotion({ maxUses: 5, usedCount: 5 }), 'PARFUM10', 'CODE_EXHAUSTED'],
      [makePromotion({ minSubtotalCents: 5000 }), 'PARFUM10', 'MIN_SUBTOTAL_NOT_MET'],
    ];

    for (const [promo, code, expectedReason] of cases) {
      const result = evaluate(promo, code);
      expect(result.promoRejection?.reason).toBe(expectedReason);
      expect(result.promoRejection?.code).toBe(code);
      expect(result.appliedPromo).toBeNull();
      expect(result.promoDiscountCents).toBe(0);
      expect(result.subtotalCents).toBe(2400);
      expect(result.totalTtcCents).toBe(2400);
    }

    // Sanity: the same valid code applies -10 % on 24,00 € -> 21,60 €
    const valid = evaluate(makePromotion(), 'PARFUM10');
    expect(valid.promoRejection).toBeNull();
    expect(valid.promoDiscountCents).toBe(240);
    expect(valid.totalTtcCents).toBe(2160);
  });

  it('reconciles Math.round integer-cent discounts across lines without drift and floors at 0,00 €', () => {
    const p1 = makeProduct({
      id: 'p1',
      slug: 'p1',
      title: 'Création A',
      priceCents: 1001,
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });
    const p2 = makeProduct({
      id: 'p2',
      slug: 'p2',
      title: 'Création B',
      priceCents: 1001,
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });
    const p3 = makeProduct({
      id: 'p3',
      slug: 'p3',
      title: 'Création C',
      priceCents: 1001,
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });

    const productsById = new Map<string, CartProductRecord>([
      [p1.id, { product: p1, categoryIds: ['cat-1'], primaryImageUrl: null, primaryImageAlt: 'A' }],
      [p2.id, { product: p2, categoryIds: ['cat-1'], primaryImageUrl: null, primaryImageAlt: 'B' }],
      [p3.id, { product: p3, categoryIds: ['cat-2'], primaryImageUrl: null, primaryImageAlt: 'C' }],
    ]);

    const inv = makeInventory();
    const availability = {
      p1: {
        status: 'IN_STOCK' as const,
        label: 'En stock',
        shipWindow: null,
        grossCapacity: 10,
        activeReserved: 0,
        availableForSale: 10,
        isPurchasable: true,
        ctaLabel: 'Ajouter au panier',
        statusDescription: null,
      },
      p2: {
        status: 'IN_STOCK' as const,
        label: 'En stock',
        shipWindow: null,
        grossCapacity: 10,
        activeReserved: 0,
        availableForSale: 10,
        isPurchasable: true,
        ctaLabel: 'Ajouter au panier',
        statusDescription: null,
      },
      p3: {
        status: 'IN_STOCK' as const,
        label: 'En stock',
        shipWindow: null,
        grossCapacity: 10,
        activeReserved: 0,
        availableForSale: 10,
        isPurchasable: true,
        ctaLabel: 'Ajouter au panier',
        statusDescription: null,
      },
    };
    void inv;

    // 3003 cents * 10% (1000 bps) = 300.3 -> Math.round = 300 cents
    // Each line is 1001 -> raw 100 cents * 3 = 300 cents
    const resPercent = calculateCartPricing({
      requestedItems: [
        { productId: 'p1', quantity: 1 },
        { productId: 'p2', quantity: 1 },
        { productId: 'p3', quantity: 1 },
      ],
      productsById,
      availabilityByProductId: availability,
      automaticCampaigns: [],
      promoCandidate: {
        promotion: makePromotion({ discountType: 'PERCENT', discountValue: 1000 }),
        targetProductIds: [],
        targetCategoryIds: [],
      },
      requestedPromoCode: 'PARFUM10',
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });

    expect(resPercent.subtotalCents).toBe(3003);
    expect(resPercent.promoDiscountCents).toBe(300);
    expect(resPercent.totalTtcCents).toBe(2703);
    const sumLineDiscounts = resPercent.items.reduce(
      (s, i) => s + i.linePromoDiscountCents,
      0,
    );
    const sumLineTotals = resPercent.items.reduce((s, i) => s + i.lineTotalCents, 0);
    expect(sumLineDiscounts).toBe(300);
    expect(sumLineTotals).toBe(2703);

    // Fixed discount exceeding subtotal floors cleanly at 0,00 €
    const resFloor = calculateCartPricing({
      requestedItems: [{ productId: 'p1', quantity: 1 }],
      productsById,
      availabilityByProductId: availability,
      automaticCampaigns: [],
      promoCandidate: {
        promotion: makePromotion({
          code: 'CADEAU50',
          discountType: 'FIXED_CENTS',
          discountValue: 5000,
        }),
        targetProductIds: [],
        targetCategoryIds: [],
      },
      requestedPromoCode: 'CADEAU50',
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });

    expect(resFloor.subtotalCents).toBe(1001);
    expect(resFloor.promoDiscountCents).toBe(1001);
    expect(resFloor.totalTtcCents).toBe(0);
    expect(resFloor.items[0]?.lineTotalCents).toBe(0);
  });

  it('applies automatic campaigns (PRODUCT/CATEGORY/CART) first, rejects non-stackable code, and stacks stackable code', async () => {
    const agenda = makeProduct({
      id: 'prod-agenda',
      slug: 'agenda',
      priceCents: 3200,
      saleMode: 'PREORDER',
      preorderQuota: 5,
      preorderSoldCount: 1,
      preorderShipWindow: 'Expédition estimée mi-décembre 2026',
    });
    const calendrier = makeProduct({
      id: 'prod-cal',
      slug: 'calendrier',
      priceCents: 2400,
      saleMode: 'CLASSIC',
      stockQuantity: 3,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });

    const autoCampaign: PromotionWithTargetsRecord = {
      promotion: makePromotion({
        id: 'auto-cat',
        name: 'Offre Agendas -5 €',
        code: null,
        scope: 'CATEGORY',
        discountType: 'FIXED_CENTS',
        discountValue: 500,
        isStackable: true,
      }),
      targetProductIds: [],
      targetCategoryIds: ['cat-agendas'],
    };

    const nonStackablePromo: PromotionWithTargetsRecord = {
      promotion: makePromotion({
        id: 'promo-nonstack',
        code: 'PARFUM10',
        isStackable: false,
      }),
      targetProductIds: [],
      targetCategoryIds: [],
    };

    const stackablePromo: PromotionWithTargetsRecord = {
      promotion: makePromotion({
        id: 'promo-stack',
        name: 'Code cumulable -10 %',
        code: 'CUMUL10',
        scope: 'CART',
        discountType: 'PERCENT',
        discountValue: 1000,
        isStackable: true,
      }),
      targetProductIds: [],
      targetCategoryIds: [],
    };

    const { store } = makeMemoryRateLimitStore();
    const repo: PricingRepository = {
      async findActiveProductsByIds(ids) {
        const all: CartProductRecord[] = [
          {
            product: agenda,
            categoryIds: ['cat-agendas'],
            primaryImageUrl: '/images/demo/a.png',
            primaryImageAlt: 'Agenda',
          },
          {
            product: calendrier,
            categoryIds: ['cat-cal'],
            primaryImageUrl: '/images/demo/c.png',
            primaryImageAlt: 'Calendrier',
          },
        ];
        return all.filter((entry) => ids.includes(entry.product.id));
      },
      async findActiveAutomaticCampaigns() {
        return [autoCampaign];
      },
      async findPromotionByCode(code) {
        if (code === 'PARFUM10') return nonStackablePromo;
        if (code === 'CUMUL10') return stackablePromo;
        return null;
      },
      async findActiveShippingZonesWithRates() {
        return [];
      },
    };

    const mod = createPricingShippingModule({
      repository: repo,
      inventory: makeInventory(),
      rateLimitStore: store,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    });

    // Non-stackable code rejected when automatic campaign applies
    const rejected = await mod.applyPromoCode(
      {
        items: [
          { productId: 'prod-agenda', quantity: 1 },
          { productId: 'prod-cal', quantity: 1 },
        ],
        promoCode: ' parfum10 ',
      },
      '192.0.2.10',
      NOW,
    );
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.code).toBe('VALIDATION_ERROR');
      expect(rejected.field).toBe('promoCode');
      expect(rejected.message).toContain('cumulable');
    }

    // Stackable code applies on remaining TTC after auto campaign:
    // Subtotal = 3200 + 2400 = 5600; auto = -500 -> remaining = 5100; 10% of 5100 = 510 -> TTC = 4590
    const stacked = await mod.applyPromoCode(
      {
        items: [
          { productId: 'prod-agenda', quantity: 1 },
          { productId: 'prod-cal', quantity: 1 },
        ],
        promoCode: 'cumul10',
      },
      '192.0.2.10',
      NOW,
    );
    expect(stacked.ok).toBe(true);
    if (stacked.ok) {
      expect(stacked.data.subtotalCents).toBe(5600);
      expect(stacked.data.autoDiscountCents).toBe(500);
      expect(stacked.data.promoDiscountCents).toBe(510);
      expect(stacked.data.totalTtcCents).toBe(4590);
      expect(stacked.data.appliedAutoCampaigns).toHaveLength(1);
      expect(stacked.data.appliedPromo?.code).toBe('CUMUL10');
      expect(stacked.data.hasPreorderItems).toBe(true);
      expect(stacked.data.isMixedPreorderCart).toBe(true);
      expect(stacked.data.preorderShipWindows).toEqual([
        'Expédition estimée mi-décembre 2026',
      ]);
      expect(stacked.data.vatEnabled).toBe(false);
      expect(stacked.data.vatCents).toBe(0);
      expect(stacked.data.totalHtCents).toBe(4590);
    }
  });

  it('caps quantities to disponible_vente, drops unavailable products, and computes reverse VAT HT + TVA = TTC', async () => {
    const activeProd = makeProduct({
      id: 'prod-1',
      slug: 'calendrier',
      priceCents: 3200,
      saleMode: 'CLASSIC',
      stockQuantity: 2,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });
    const soldOutProd = makeProduct({
      id: 'prod-2',
      slug: 'epuise',
      priceCents: 1200,
      saleMode: 'CLASSIC',
      stockQuantity: 0,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });

    const vatSettings: StoreSettings = {
      ...DEFAULT_STORE_SETTINGS,
      vatEnabled: true,
      vatRateBps: 2000,
      vatMention: 'TVA 20 % incluse',
    };

    const { store, calls } = makeMemoryRateLimitStore();
    const mod = createPricingShippingModule({
      repository: {
        async findActiveProductsByIds() {
          return [
            {
              product: activeProd,
              categoryIds: [],
              primaryImageUrl: null,
              primaryImageAlt: activeProd.title,
            },
            {
              product: soldOutProd,
              categoryIds: [],
              primaryImageUrl: null,
              primaryImageAlt: soldOutProd.title,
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
          return [];
        },
      },
      inventory: makeInventory(),
      rateLimitStore: store,
      getStoreSettings: async () => vatSettings,
    });

    const res = await mod.evaluateCart(
      {
        items: [
          { productId: 'prod-1', quantity: 5 },
          { productId: 'prod-2', quantity: 1 },
          { productId: 'prod-missing', quantity: 1 },
        ],
      },
      '2001:db8:abcd:1234::/64',
      NOW,
    );

    expect(calls).toHaveLength(0);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.items).toHaveLength(1);
      expect(res.data.items[0]?.quantity).toBe(2);
      expect(res.data.items[0]?.wasQuantityAdjusted).toBe(true);
      expect(res.data.notices.length).toBeGreaterThanOrEqual(2);
      // 2 * 3200 = 6400 TTC; HT = Math.round(6400 * 10000 / 12000) = 5333; TVA = 1067
      expect(res.data.totalTtcCents).toBe(6400);
      expect(res.data.totalHtCents).toBe(5333);
      expect(res.data.vatCents).toBe(1067);
      expect(res.data.totalHtCents + res.data.vatCents).toBe(res.data.totalTtcCents);
    }
  });

  it('enforces 10 attempts / 15 min IP rate limit on applyPromoCode and invalid codes in evaluateCart', async () => {
    const activeProd = makeProduct({
      id: 'prod-1',
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });

    const expiredPromo: PromotionWithTargetsRecord = {
      promotion: makePromotion({
        code: 'EXPIRE',
        endsAt: new Date('2026-01-01T00:00:00.000Z'),
      }),
      targetProductIds: [],
      targetCategoryIds: [],
    };
    const exhaustedPromo: PromotionWithTargetsRecord = {
      promotion: makePromotion({
        code: 'EPUISE',
        maxUses: 5,
        usedCount: 5,
      }),
      targetProductIds: [],
      targetCategoryIds: [],
    };
    const minSubtotalPromo: PromotionWithTargetsRecord = {
      promotion: makePromotion({
        code: 'MIN50',
        minSubtotalCents: 5000,
      }),
      targetProductIds: [],
      targetCategoryIds: [],
    };
    const validPromo: PromotionWithTargetsRecord = {
      promotion: makePromotion({ code: 'PARFUM10' }),
      targetProductIds: [],
      targetCategoryIds: [],
    };

    const { store, calls } = makeMemoryRateLimitStore();
    const mod = createPricingShippingModule({
      repository: {
        async findActiveProductsByIds() {
          return [
            {
              product: activeProd,
              categoryIds: [],
              primaryImageUrl: null,
              primaryImageAlt: activeProd.title,
            },
          ];
        },
        async findActiveAutomaticCampaigns() {
          return [];
        },
        async findPromotionByCode(code) {
          if (code === 'EXPIRE') return expiredPromo;
          if (code === 'EPUISE') return exhaustedPromo;
          if (code === 'MIN50') return minSubtotalPromo;
          if (code === 'PARFUM10') return validPromo;
          return null;
        },
        async findActiveShippingZonesWithRates() {
          return [];
        },
      },
      inventory: makeInventory(),
      rateLimitStore: store,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    });

    const ipKey = '2001:db8:0001:0002::/64';

    // Valid code in evaluateCart does NOT consume rate limit
    const evalValid = await mod.evaluateCart(
      { items: [{ productId: 'prod-1', quantity: 1 }], promoCode: 'PARFUM10' },
      ipKey,
      NOW,
    );
    expect(evalValid.ok).toBe(true);
    expect(calls).toHaveLength(0);

    // Exhausted, expired, min_subtotal, and unknown codes
    const rExpired = await mod.applyPromoCode(
      { items: [{ productId: 'prod-1', quantity: 1 }], promoCode: 'EXPIRE' },
      ipKey,
      NOW,
    );
    expect(rExpired.ok).toBe(false);
    if (!rExpired.ok) expect(rExpired.message).toContain('expiré');

    const rExhausted = await mod.applyPromoCode(
      { items: [{ productId: 'prod-1', quantity: 1 }], promoCode: 'EPUISE' },
      ipKey,
      NOW,
    );
    expect(rExhausted.ok).toBe(false);
    if (!rExhausted.ok) expect(rExhausted.message).toContain('limite');

    const rMin = await mod.applyPromoCode(
      { items: [{ productId: 'prod-1', quantity: 1 }], promoCode: 'MIN50' },
      ipKey,
      NOW,
    );
    expect(rMin.ok).toBe(false);
    if (!rMin.ok) expect(rMin.message).toContain('50,00');

    // Remaining 7 attempts up to PROMO_RATE_LIMIT_MAX (10) via evaluateCart anti-bypass
    for (let i = 3; i < PROMO_RATE_LIMIT_MAX; i += 1) {
      const evalInvalid = await mod.evaluateCart(
        { items: [{ productId: 'prod-1', quantity: 1 }], promoCode: `GUESS${i}` },
        ipKey,
        NOW,
      );
      expect(evalInvalid.ok).toBe(true);
      if (evalInvalid.ok) {
        expect(evalInvalid.data.promoRejection?.reason).toBe('CODE_INVALID');
      }
    }

    expect(calls).toHaveLength(10);
    expect(calls[0]?.key).toBe(buildRateLimitKey('promo', ipKey));

    // 11th attempt via evaluateCart is RATE_LIMITED (even for a valid code: EH-1 oracle protection)
    const blockedValidEval = await mod.evaluateCart(
      { items: [{ productId: 'prod-1', quantity: 1 }], promoCode: 'PARFUM10' },
      ipKey,
      NOW,
    );
    expect(blockedValidEval.ok).toBe(false);
    if (!blockedValidEval.ok) {
      expect(blockedValidEval.code).toBe('RATE_LIMITED');
    }

    // 12th attempt via evaluateCart with invalid code is also RATE_LIMITED
    const blockedEval = await mod.evaluateCart(
      { items: [{ productId: 'prod-1', quantity: 1 }], promoCode: 'GUESS_OVER' },
      ipKey,
      NOW,
    );
    expect(blockedEval.ok).toBe(false);
    if (!blockedEval.ok) {
      expect(blockedEval.code).toBe('RATE_LIMITED');
    }

    // 13th attempt via applyPromoCode is also RATE_LIMITED
    const blockedApply = await mod.applyPromoCode(
      { items: [{ productId: 'prod-1', quantity: 1 }], promoCode: 'PARFUM10' },
      ipKey,
      NOW,
    );
    expect(blockedApply.ok).toBe(false);
    if (!blockedApply.ok) {
      expect(blockedApply.code).toBe('RATE_LIMITED');
    }
  });

  it('covers delta > 0 / delta < 0 reconciliation, invalid qty filtering, PRODUCT scope, CODE_NOT_APPLICABLE, EMPTY_CART without rate-limit consume, and multi-auto stackability', async () => {
    const p1 = makeProduct({
      id: 'p1',
      slug: 'p1',
      priceCents: 334,
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });
    const p2 = makeProduct({
      id: 'p2',
      slug: 'p2',
      priceCents: 334,
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });
    const p3 = makeProduct({
      id: 'p3',
      slug: 'p3',
      priceCents: 334,
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });

    const makeAvail = () => ({
      status: 'IN_STOCK' as const,
      label: 'En stock',
      shipWindow: null,
      grossCapacity: 10,
      activeReserved: 0,
      availableForSale: 10,
      isPurchasable: true,
      ctaLabel: 'Ajouter au panier',
      statusDescription: null,
    });

    const productsById = new Map<string, CartProductRecord>([
      ['p1', { product: p1, categoryIds: ['c1'], primaryImageUrl: null, primaryImageAlt: '1' }],
      ['p2', { product: p2, categoryIds: ['c1'], primaryImageUrl: null, primaryImageAlt: '2' }],
      ['p3', { product: p3, categoryIds: ['c2'], primaryImageUrl: null, primaryImageAlt: '3' }],
    ]);
    const availMap = { p1: makeAvail(), p2: makeAvail(), p3: makeAvail() };

    // delta > 0: 3 * 334 = 1002; 10% = 100; Math.round(33.33)=33 * 3 = 99 -> delta +1
    const deltaPos = calculateCartPricing({
      requestedItems: [
        { productId: 'p1', quantity: 1 },
        { productId: 'p2', quantity: 1 },
        { productId: 'p3', quantity: 1 },
        { productId: 'p1', quantity: 0 },
        { productId: 'p2', quantity: Number.NaN },
        { productId: 'p3', quantity: -2 },
      ],
      productsById,
      availabilityByProductId: availMap,
      automaticCampaigns: [],
      promoCandidate: {
        promotion: makePromotion({ code: 'PARFUM10', discountType: 'PERCENT', discountValue: 1000 }),
        targetProductIds: [],
        targetCategoryIds: [],
      },
      requestedPromoCode: 'PARFUM10',
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(deltaPos.totalQuantity).toBe(3);
    expect(deltaPos.promoDiscountCents).toBe(100);
    expect(deltaPos.items.map((i) => i.linePromoDiscountCents)).toEqual([34, 33, 33]);

    // delta < 0: 3 * 167 = 501; 10% = 50; Math.round(16.66)=17 * 3 = 51 -> delta -1
    const q1 = makeProduct({ ...p1, id: 'q1', priceCents: 167 });
    const q2 = makeProduct({ ...p2, id: 'q2', priceCents: 167 });
    const q3 = makeProduct({ ...p3, id: 'q3', priceCents: 167 });
    const deltaNeg = calculateCartPricing({
      requestedItems: [
        { productId: 'q1', quantity: 1 },
        { productId: 'q2', quantity: 1 },
        { productId: 'q3', quantity: 1 },
      ],
      productsById: new Map([
        ['q1', { product: q1, categoryIds: [], primaryImageUrl: null, primaryImageAlt: '1' }],
        ['q2', { product: q2, categoryIds: [], primaryImageUrl: null, primaryImageAlt: '2' }],
        ['q3', { product: q3, categoryIds: [], primaryImageUrl: null, primaryImageAlt: '3' }],
      ]),
      availabilityByProductId: { q1: makeAvail(), q2: makeAvail(), q3: makeAvail() },
      automaticCampaigns: [],
      promoCandidate: {
        promotion: makePromotion({ code: 'PARFUM10', discountType: 'PERCENT', discountValue: 1000 }),
        targetProductIds: [],
        targetCategoryIds: [],
      },
      requestedPromoCode: 'PARFUM10',
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(deltaNeg.promoDiscountCents).toBe(50);
    expect(deltaNeg.items.map((i) => i.linePromoDiscountCents)).toEqual([17, 17, 16]);

    // PRODUCT scope targeting + multi-auto campaign stackability
    const autoProductStackable: PromotionWithTargetsRecord = {
      promotion: makePromotion({
        id: 'auto-prod',
        name: 'Remise p1',
        code: null,
        scope: 'PRODUCT',
        discountType: 'FIXED_CENTS',
        discountValue: 100,
        isStackable: true,
      }),
      targetProductIds: ['p1'],
      targetCategoryIds: [],
    };
    const autoCartNonStackable: PromotionWithTargetsRecord = {
      promotion: makePromotion({
        id: 'auto-cart-nostack',
        name: 'Panier non cumulable',
        code: null,
        scope: 'CART',
        discountType: 'FIXED_CENTS',
        discountValue: 50,
        isStackable: false,
      }),
      targetProductIds: [],
      targetCategoryIds: [],
    };
    const autoCartStackable: PromotionWithTargetsRecord = {
      promotion: makePromotion({
        id: 'auto-cart-stack',
        name: 'Panier cumulable',
        code: null,
        scope: 'CART',
        discountType: 'FIXED_CENTS',
        discountValue: 50,
        isStackable: true,
      }),
      targetProductIds: [],
      targetCategoryIds: [],
    };

    const multiAuto = calculateCartPricing({
      requestedItems: [
        { productId: 'p1', quantity: 1 },
        { productId: 'p2', quantity: 1 },
      ],
      productsById,
      availabilityByProductId: availMap,
      automaticCampaigns: [autoProductStackable, autoCartNonStackable, autoCartStackable],
      promoCandidate: {
        promotion: makePromotion({
          id: 'promo-p2',
          code: 'P2ONLY',
          scope: 'PRODUCT',
          discountType: 'FIXED_CENTS',
          discountValue: 50,
          isStackable: true,
        }),
        targetProductIds: ['p2'],
        targetCategoryIds: [],
      },
      requestedPromoCode: 'P2ONLY',
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    // autoProductStackable (100 on p1) + autoCartStackable (50 on p1+p2); autoCartNonStackable skipped
    expect(multiAuto.appliedAutoCampaigns.map((c) => c.id)).toEqual([
      'auto-prod',
      'auto-cart-stack',
    ]);
    expect(multiAuto.autoDiscountCents).toBe(150);
    expect(multiAuto.promoDiscountCents).toBe(50);

    // CODE_NOT_APPLICABLE: untargeted product & 0-cent rounded discount
    const untargeted = calculateCartPricing({
      requestedItems: [{ productId: 'p1', quantity: 1 }],
      productsById,
      availabilityByProductId: availMap,
      automaticCampaigns: [],
      promoCandidate: {
        promotion: makePromotion({ code: 'P3ONLY', scope: 'PRODUCT' }),
        targetProductIds: ['p3'],
        targetCategoryIds: [],
      },
      requestedPromoCode: 'P3ONLY',
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(untargeted.appliedPromo).toBeNull();
    expect(untargeted.promoRejection?.reason).toBe('CODE_NOT_APPLICABLE');

    const tinyProd = makeProduct({ ...p1, id: 'tiny', priceCents: 4 });
    const zeroRounded = calculateCartPricing({
      requestedItems: [{ productId: 'tiny', quantity: 1 }],
      productsById: new Map([
        ['tiny', { product: tinyProd, categoryIds: [], primaryImageUrl: null, primaryImageAlt: 't' }],
      ]),
      availabilityByProductId: { tiny: makeAvail() },
      automaticCampaigns: [],
      promoCandidate: {
        promotion: makePromotion({ code: 'PARFUM10', discountType: 'PERCENT', discountValue: 1000 }),
        targetProductIds: [],
        targetCategoryIds: [],
      },
      requestedPromoCode: 'PARFUM10',
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(zeroRounded.appliedPromo).toBeNull();
    expect(zeroRounded.promoRejection?.reason).toBe('CODE_NOT_APPLICABLE');

    // EMPTY_CART on applyPromoCode does NOT consume rateLimitStore
    const { store, calls } = makeMemoryRateLimitStore();
    const mod = createPricingShippingModule({
      repository: {
        async findActiveProductsByIds() {
          return [];
        },
        async findActiveAutomaticCampaigns() {
          return [];
        },
        async findPromotionByCode() {
          return null;
        },
        async findActiveShippingZonesWithRates() {
          return [];
        },
      },
      inventory: makeInventory(),
      rateLimitStore: store,
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    });
    const emptyPromo = await mod.applyPromoCode({ items: [], promoCode: 'PARFUM10' }, '192.0.2.1', NOW);
    expect(emptyPromo.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('verifies createPgPricingRepository hydration and createPgRateLimitStore().peek SQL behavior', async () => {
    const prodUuid = '11111111-1111-4111-8111-111111111111';
    const catUuid = '22222222-2222-4222-8222-222222222222';
    const promoUuid = '33333333-3333-4333-8333-333333333333';
    const productRow = makeProduct({ id: prodUuid });
    const promoRow = makePromotion({ id: promoUuid, code: 'PARFUM10' });

    const orderByMock = vi.fn().mockResolvedValueOnce([
      {
        id: 'img-1',
        productId: prodUuid,
        r2Key: '/images/demo/agenda.png',
        altText: 'Agenda',
        isDecorative: false,
        isPrimary: true,
        isHoverAlt: false,
        sortOrder: 0,
        createdAt: NOW,
      },
    ]);
    const limitMock = vi
      .fn()
      // findPromotionByCode
      .mockResolvedValueOnce([promoRow])
      // peek: missing row
      .mockResolvedValueOnce([])
      // peek: expired row
      .mockResolvedValueOnce([{ count: 12, expiresAt: new Date('2026-11-27T11:00:00.000Z') }])
      // peek: under limit
      .mockResolvedValueOnce([{ count: 9, expiresAt: new Date('2026-11-27T13:00:00.000Z') }])
      // peek: at limit
      .mockResolvedValueOnce([{ count: 10, expiresAt: new Date('2026-11-27T13:00:00.000Z') }]);

    const innerJoinWhereMock = vi
      .fn()
      .mockResolvedValueOnce([{ productId: prodUuid, categoryId: catUuid }]);
    const innerJoinMock = vi.fn(() => ({ where: innerJoinWhereMock }));

    const whereMock = vi
      .fn()
      // 1. products select
      .mockResolvedValueOnce([productRow])
      // 2. productImages select().from().where().orderBy()
      .mockReturnValueOnce({ orderBy: orderByMock })
      // 3. findActiveAutomaticCampaigns -> empty
      .mockResolvedValueOnce([])
      // 4. findPromotionByCode -> .limit()
      .mockReturnValueOnce({ limit: limitMock })
      // 5. hydratePromotionTargets -> targets
      .mockResolvedValueOnce([
        { id: 't1', promotionId: promoUuid, productId: prodUuid, categoryId: null },
      ])
      // 6-9. peek queries -> .limit()
      .mockReturnValue({ limit: limitMock });

    const fromMock = vi.fn(() => ({
      where: whereMock,
      innerJoin: innerJoinMock,
    }));
    const selectMock = vi.fn(() => ({ from: fromMock }));

    vi.doMock('postgres', () => ({
      default: vi.fn(() => ({ end: vi.fn().mockResolvedValue(undefined) })),
    }));
    vi.doMock('drizzle-orm/postgres-js', () => ({
      drizzle: vi.fn(() => ({ select: selectMock })),
    }));

    const originalDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/test_db';

    try {
      const { createPgPricingRepository, createPgRateLimitStore } = await import('@/infra/db');
      const repo = createPgPricingRepository();

      // Non-UUID ids are filtered before querying Postgres
      await expect(repo.findActiveProductsByIds(['not-a-uuid'])).resolves.toEqual([]);

      const foundProducts = await repo.findActiveProductsByIds([prodUuid, 'bad-id']);
      expect(foundProducts).toHaveLength(1);
      expect(foundProducts[0]?.categoryIds).toEqual([catUuid]);
      expect(foundProducts[0]?.primaryImageUrl).toBe('/images/demo/agenda.png');

      await expect(repo.findActiveAutomaticCampaigns(NOW)).resolves.toEqual([]);

      const foundPromo = await repo.findPromotionByCode('PARFUM10');
      expect(foundPromo?.promotion.code).toBe('PARFUM10');
      expect(foundPromo?.targetProductIds).toEqual([prodUuid]);

      const store = createPgRateLimitStore();
      await expect(store.peek!({ key: 'promo:1.2.3.4', limit: 10, now: NOW })).resolves.toEqual({
        allowed: true,
        count: 0,
      });
      await expect(store.peek!({ key: 'promo:1.2.3.4', limit: 10, now: NOW })).resolves.toEqual({
        allowed: true,
        count: 0,
      });
      await expect(store.peek!({ key: 'promo:1.2.3.4', limit: 10, now: NOW })).resolves.toEqual({
        allowed: true,
        count: 9,
      });
      await expect(store.peek!({ key: 'promo:1.2.3.4', limit: 10, now: NOW })).resolves.toEqual({
        allowed: false,
        count: 10,
      });

      // Verify findActiveShippingZonesWithRates SQL filtering, ordering & ratesByZone grouping
      const zoneA = {
        id: 'zone-a',
        code: 'LOCAL_TOULOUSE',
        name: 'Toulouse',
        description: null,
        countryCodes: ['FR'],
        postalPrefixes: [],
        freeShippingThresholdCents: 0,
        customsMode: 'NONE',
        customsSurchargeCents: 0,
        customsNotice: null,
        pickupDistrict: 'Saint-Cyprien',
        pickupInstructions: 'Consignes',
        isActive: true,
        sortOrder: 0,
        createdAt: NOW,
        updatedAt: NOW,
      };
      const zoneB = {
        ...zoneA,
        id: 'zone-b',
        code: 'FR_METRO',
        name: 'France',
        sortOrder: 1,
      };
      const rateA1 = {
        id: 'rate-a1',
        zoneId: 'zone-a',
        carrierMethod: 'LOCAL_PICKUP',
        label: 'Retrait Toulouse',
        formatFilter: 'STANDARD',
        minWeightGrams: 0,
        maxWeightGrams: 30000,
        priceCents: 0,
        estimatedDaysLabel: '24-48h',
        isActive: true,
        sortOrder: 0,
        createdAt: NOW,
        updatedAt: NOW,
      };
      const rateB1 = {
        ...rateA1,
        id: 'rate-b1',
        zoneId: 'zone-b',
        carrierMethod: 'HOME_STANDARD',
        label: 'Colissimo',
        priceCents: 490,
      };
      const rateB2 = {
        ...rateA1,
        id: 'rate-b2',
        zoneId: 'zone-b',
        carrierMethod: 'RELAY_POINT',
        label: 'Point Relais',
        priceCents: 390,
      };

      const shippingOrderByMock = vi
        .fn()
        .mockResolvedValueOnce([zoneA, zoneB])
        .mockResolvedValueOnce([rateA1, rateB1, rateB2])
        .mockResolvedValueOnce([]);
      whereMock.mockImplementation(() => ({ orderBy: shippingOrderByMock }));

      const hydratedZones = await repo.findActiveShippingZonesWithRates();
      expect(hydratedZones).toHaveLength(2);
      expect(hydratedZones[0]?.zone.code).toBe('LOCAL_TOULOUSE');
      expect(hydratedZones[0]?.rates).toEqual([rateA1]);
      expect(hydratedZones[1]?.zone.code).toBe('FR_METRO');
      expect(hydratedZones[1]?.rates).toEqual([rateB1, rateB2]);

      const emptyZones = await repo.findActiveShippingZonesWithRates();
      expect(emptyZones).toEqual([]);
    } finally {
      process.env.DATABASE_URL = originalDbUrl;
    }
  });

  it('computes orderType (CLASSIC/PREORDER/MIXED), consolidatedShipWindow (latest FR/ISO date), and validates maxUsesPerCustomer', () => {
    expect(
      selectLatestShipWindow([
        'Expédition estimée mi-décembre 2026',
        'Expédition estimée fin janvier 2027',
      ]),
    ).toBe('Expédition estimée fin janvier 2027');

    expect(
      selectLatestShipWindow([
        'Expédition estimée fin janvier 2027',
        'Expédition prévue le 2027-02-15',
        'Expédition début janvier 2027',
      ]),
    ).toBe('Expédition prévue le 2027-02-15');

    expect(
      selectLatestShipWindow([
        'Expédition prévue le 20/01/2027',
        'Expédition prévue le 05/02/2027',
      ]),
    ).toBe('Expédition prévue le 05/02/2027');

    const classicProd = makeProduct({
      id: 'prod-classic',
      saleMode: 'CLASSIC',
      stockQuantity: 5,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });
    const preorderEarly = makeProduct({
      id: 'prod-pre-1',
      saleMode: 'PREORDER',
      preorderQuota: 10,
      preorderSoldCount: 2,
      preorderShipWindow: 'Expédition estimée mi-décembre 2026',
    });
    const preorderLate = makeProduct({
      id: 'prod-pre-2',
      saleMode: 'PREORDER',
      preorderQuota: 10,
      preorderSoldCount: 2,
      preorderShipWindow: 'Expédition estimée fin janvier 2027',
    });

    const productsById = new Map<string, CartProductRecord>([
      [classicProd.id, { product: classicProd, categoryIds: [], primaryImageUrl: null, primaryImageAlt: 'C' }],
      [preorderEarly.id, { product: preorderEarly, categoryIds: [], primaryImageUrl: null, primaryImageAlt: 'P1' }],
      [preorderLate.id, { product: preorderLate, categoryIds: [], primaryImageUrl: null, primaryImageAlt: 'P2' }],
    ]);
    const availabilityByProductId = {
      [classicProd.id]: {
        status: 'IN_STOCK' as const,
        label: 'En stock',
        shipWindow: null,
        grossCapacity: 5,
        activeReserved: 0,
        availableForSale: 5,
        isPurchasable: true,
        ctaLabel: 'Ajouter au panier',
        statusDescription: null,
      },
      [preorderEarly.id]: {
        status: 'PREORDER' as const,
        label: 'Précommande · Expédition estimée mi-décembre 2026',
        shipWindow: 'Expédition estimée mi-décembre 2026',
        grossCapacity: 8,
        activeReserved: 0,
        availableForSale: 8,
        isPurchasable: true,
        ctaLabel: 'Précommander',
        statusDescription: null,
      },
      [preorderLate.id]: {
        status: 'PREORDER' as const,
        label: 'Précommande · Expédition estimée fin janvier 2027',
        shipWindow: 'Expédition estimée fin janvier 2027',
        grossCapacity: 8,
        activeReserved: 0,
        availableForSale: 8,
        isPurchasable: true,
        ctaLabel: 'Précommander',
        statusDescription: null,
      },
    };

    const classicCart = calculateCartPricing({
      requestedItems: [{ productId: classicProd.id, quantity: 1 }],
      productsById,
      availabilityByProductId,
      automaticCampaigns: [],
      promoCandidate: null,
      requestedPromoCode: null,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(classicCart.orderType).toBe('CLASSIC');
    expect(classicCart.consolidatedShipWindow).toBeNull();

    const mixedCart = calculateCartPricing({
      requestedItems: [
        { productId: classicProd.id, quantity: 1 },
        { productId: preorderEarly.id, quantity: 1 },
        { productId: preorderLate.id, quantity: 1 },
      ],
      productsById,
      availabilityByProductId,
      automaticCampaigns: [],
      promoCandidate: null,
      requestedPromoCode: null,
      storeSettings: DEFAULT_STORE_SETTINGS,
      now: NOW,
    });
    expect(mixedCart.orderType).toBe('MIXED');
    expect(mixedCart.isMixedPreorderCart).toBe(true);
    expect(mixedCart.consolidatedShipWindow).toBe('Expédition estimée fin janvier 2027');

    expect(
      promotionRowSchema.safeParse(makePromotion({ maxUsesPerCustomer: 2 })).success,
    ).toBe(true);
    expect(
      promotionRowSchema.safeParse(makePromotion({ maxUsesPerCustomer: 0 })).success,
    ).toBe(false);
  });
});

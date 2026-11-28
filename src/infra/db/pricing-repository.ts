import { and, asc, desc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import {
  categories,
  productCategories,
  productImages,
  products,
  promotions,
  promotionTargets,
  shippingRates,
  shippingZones,
  type PromotionRow,
  type ShippingRateRow,
} from '@/db/schema';
import { resolveMediaUrl } from '@/lib/media-url';
import type {
  CartProductRecord,
  PricingRepository,
  PromotionWithTargetsRecord,
  ShippingZoneWithRatesRecord,
} from '@/modules/pricing-shipping';
import { getDb } from './index';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createPgPricingRepository(): PricingRepository {
  async function hydratePromotionTargets(
    promoRows: readonly PromotionRow[],
  ): Promise<PromotionWithTargetsRecord[]> {
    const db = getDb();
    if (!db || promoRows.length === 0) {
      return [];
    }

    const promoIds = promoRows.map((row) => row.id);
    const targetRows = await db
      .select()
      .from(promotionTargets)
      .where(inArray(promotionTargets.promotionId, promoIds));

    const productTargetsByPromo = new Map<string, string[]>();
    const categoryTargetsByPromo = new Map<string, string[]>();

    for (const target of targetRows) {
      if (target.productId) {
        const list = productTargetsByPromo.get(target.promotionId) ?? [];
        list.push(target.productId);
        productTargetsByPromo.set(target.promotionId, list);
      }
      if (target.categoryId) {
        const list = categoryTargetsByPromo.get(target.promotionId) ?? [];
        list.push(target.categoryId);
        categoryTargetsByPromo.set(target.promotionId, list);
      }
    }

    return promoRows.map((promotion) => ({
      promotion,
      targetProductIds: productTargetsByPromo.get(promotion.id) ?? [],
      targetCategoryIds: categoryTargetsByPromo.get(promotion.id) ?? [],
    }));
  }

  return {
    async findActiveProductsByIds(
      productIds: readonly string[],
    ): Promise<CartProductRecord[]> {
      const db = getDb();
      const validIds = productIds.filter((id) => UUID_REGEX.test(id));
      if (!db || validIds.length === 0) {
        return [];
      }

      const productRows = await db
        .select()
        .from(products)
        .where(
          and(
            inArray(products.id, validIds),
            eq(products.isActive, true),
            isNull(products.deletedAt),
          ),
        );

      if (productRows.length === 0) {
        return [];
      }

      const foundIds = productRows.map((row) => row.id);
      const [imageRows, categoryLinks] = await Promise.all([
        db
          .select()
          .from(productImages)
          .where(inArray(productImages.productId, foundIds))
          .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder)),
        db
          .select({
            productId: productCategories.productId,
            categoryId: productCategories.categoryId,
          })
          .from(productCategories)
          .innerJoin(categories, eq(productCategories.categoryId, categories.id))
          .where(
            and(
              inArray(productCategories.productId, foundIds),
              eq(categories.isActive, true),
            ),
          ),
      ]);

      const primaryImageByProduct = new Map<
        string,
        { url: string | null; alt: string }
      >();
      for (const img of imageRows) {
        if (primaryImageByProduct.has(img.productId)) {
          continue;
        }
        const resolvedUrl = resolveMediaUrl(img.r2Key);
        if (!resolvedUrl) {
          continue;
        }
        primaryImageByProduct.set(img.productId, {
          url: resolvedUrl,
          alt: img.isDecorative ? '' : (img.altText ?? ''),
        });
      }

      const categoryIdsByProduct = new Map<string, string[]>();
      for (const link of categoryLinks) {
        const list = categoryIdsByProduct.get(link.productId) ?? [];
        list.push(link.categoryId);
        categoryIdsByProduct.set(link.productId, list);
      }

      return productRows.map((product) => {
        const primary = primaryImageByProduct.get(product.id);
        return {
          product,
          categoryIds: categoryIdsByProduct.get(product.id) ?? [],
          primaryImageUrl: primary?.url ?? null,
          primaryImageAlt: primary?.alt ?? product.title,
        };
      });
    },

    async findActiveAutomaticCampaigns(
      now: Date,
    ): Promise<PromotionWithTargetsRecord[]> {
      const db = getDb();
      if (!db) {
        return [];
      }

      const promoRows = await db
        .select()
        .from(promotions)
        .where(
          and(
            isNull(promotions.code),
            eq(promotions.isActive, true),
            or(isNull(promotions.startsAt), lte(promotions.startsAt, now)),
            or(isNull(promotions.endsAt), gte(promotions.endsAt, now)),
          ),
        );

      return hydratePromotionTargets(promoRows);
    },

    async findPromotionByCode(
      normalizedCode: string,
    ): Promise<PromotionWithTargetsRecord | null> {
      const db = getDb();
      if (!db || !normalizedCode) {
        return null;
      }

      const promoRows = await db
        .select()
        .from(promotions)
        .where(eq(promotions.code, normalizedCode))
        .limit(1);

      if (promoRows.length === 0) {
        return null;
      }

      const hydrated = await hydratePromotionTargets(promoRows);
      return hydrated[0] ?? null;
    },

    async findActiveShippingZonesWithRates(): Promise<ShippingZoneWithRatesRecord[]> {
      const db = getDb();
      if (!db) {
        return [];
      }

      const zoneRows = await db
        .select()
        .from(shippingZones)
        .where(eq(shippingZones.isActive, true))
        .orderBy(asc(shippingZones.sortOrder), asc(shippingZones.code));

      if (zoneRows.length === 0) {
        return [];
      }

      const zoneIds = zoneRows.map((zone) => zone.id);
      const rateRows = await db
        .select()
        .from(shippingRates)
        .where(
          and(
            inArray(shippingRates.zoneId, zoneIds),
            eq(shippingRates.isActive, true),
          ),
        )
        .orderBy(asc(shippingRates.sortOrder), asc(shippingRates.minWeightGrams));

      const ratesByZone = new Map<string, ShippingRateRow[]>();
      for (const rate of rateRows) {
        const list = ratesByZone.get(rate.zoneId) ?? [];
        list.push(rate);
        ratesByZone.set(rate.zoneId, list);
      }

      return zoneRows.map((zone) => ({
        zone,
        rates: ratesByZone.get(zone.id) ?? [],
      }));
    },
  };
}

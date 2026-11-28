import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  categories,
  checkoutIntents,
  productCategories,
  productImages,
  products,
  promotionRedemptions,
  promotions,
  promotionTargets,
  shippingRates,
  shippingZones,
  stockReservations,
  storeSettings,
  type PromotionRow,
  type ShippingRateRow,
  type StoreSettingsRow,
} from '@/db/schema';
import { resolveMediaUrl } from '@/lib/media-url';
import type {
  CheckoutIntentStatusRecord,
  CheckoutRepository,
  CheckoutReservationTransactionContext,
  InsertCheckoutIntentRecord,
  InsertPromotionRedemptionRecord,
  InsertStockReservationRecord,
  PromotionUsageCounts,
  ReleaseCheckoutDraftResult,
} from '@/modules/checkout-orders';
import type {
  CartProductRecord,
  PromotionWithTargetsRecord,
  ShippingZoneWithRatesRecord,
} from '@/modules/pricing-shipping';
import { getDb } from './index';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DrizzleTx = Parameters<
  Parameters<NonNullable<ReturnType<typeof getDb>>['transaction']>[0]
>[0];

async function acquireSessionAdvisoryLock(
  tx: DrizzleTx,
  sessionTokenHash: string,
): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${sessionTokenHash}, 0))`,
  );
}

async function releaseSessionRowsInTx(
  tx: DrizzleTx,
  sessionTokenHash: string,
  now: Date,
): Promise<ReleaseCheckoutDraftResult> {
  const [releasedReservations, releasedRedemptions, releasedIntents] = await Promise.all([
    tx
      .update(stockReservations)
      .set({
        status: 'RELEASED',
        releasedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(stockReservations.checkoutSessionTokenHash, sessionTokenHash),
          eq(stockReservations.status, 'RESERVED'),
        ),
      )
      .returning({ id: stockReservations.id }),
    tx
      .update(promotionRedemptions)
      .set({
        status: 'RELEASED',
        releasedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(promotionRedemptions.checkoutSessionTokenHash, sessionTokenHash),
          eq(promotionRedemptions.status, 'RESERVED'),
        ),
      )
      .returning({ id: promotionRedemptions.id }),
    tx
      .update(checkoutIntents)
      .set({
        status: 'RELEASED',
        releasedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(checkoutIntents.checkoutSessionTokenHash, sessionTokenHash),
          inArray(checkoutIntents.status, ['INITIATED', 'PAYMENT_CREATED']),
        ),
      )
      .returning({
        id: checkoutIntents.id,
        paymentIntentId: checkoutIntents.paymentIntentId,
      }),
  ]);

  const releasedPaymentIntentIds = releasedIntents
    .map((row) => row.paymentIntentId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);

  return {
    releasedIntentsCount: releasedIntents.length,
    releasedReservationsCount: releasedReservations.length,
    releasedRedemptionsCount: releasedRedemptions.length,
    ...(releasedPaymentIntentIds.length > 0 ? { releasedPaymentIntentIds } : {}),
  };
}

function createTxContext(tx: DrizzleTx): CheckoutReservationTransactionContext {
  return {
    async lockSession(sessionTokenHash: string): Promise<void> {
      await acquireSessionAdvisoryLock(tx, sessionTokenHash);
    },

    async lockProductsForUpdate(
      productIds: readonly string[],
    ): Promise<CartProductRecord[]> {
      const validIds = Array.from(new Set(productIds))
        .filter((id) => UUID_REGEX.test(id))
        .sort((a, b) => a.localeCompare(b));
      if (validIds.length === 0) {
        return [];
      }

      const productRows = await tx
        .select()
        .from(products)
        .where(
          and(
            inArray(products.id, validIds),
            eq(products.isActive, true),
            isNull(products.deletedAt),
          ),
        )
        .orderBy(asc(products.id))
        .for('update');

      if (productRows.length === 0) {
        return [];
      }

      const foundIds = productRows.map((row) => row.id);
      const [imageRows, categoryLinks] = await Promise.all([
        tx
          .select()
          .from(productImages)
          .where(inArray(productImages.productId, foundIds))
          .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder)),
        tx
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

    async lockPromotionsForUpdate(
      normalizedPromoCode: string | null,
    ): Promise<PromotionWithTargetsRecord[]> {
      const whereCondition = normalizedPromoCode
        ? or(
            and(isNull(promotions.code), eq(promotions.isActive, true)),
            eq(promotions.code, normalizedPromoCode),
          )
        : and(isNull(promotions.code), eq(promotions.isActive, true));

      const promoRows: PromotionRow[] = await tx
        .select()
        .from(promotions)
        .where(whereCondition)
        .orderBy(asc(promotions.id))
        .for('update');

      if (promoRows.length === 0) {
        return [];
      }

      const promoIds = promoRows.map((row) => row.id);
      const targetRows = await tx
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
    },

    async releaseSessionReservations(
      sessionTokenHash: string,
      now: Date,
    ): Promise<ReleaseCheckoutDraftResult> {
      return releaseSessionRowsInTx(tx, sessionTokenHash, now);
    },

    async countActiveReservedByProductIds(
      productIds: readonly string[],
      now: Date,
    ): Promise<Record<string, number>> {
      const validIds = Array.from(new Set(productIds)).filter((id) =>
        UUID_REGEX.test(id),
      );
      if (validIds.length === 0) {
        return {};
      }

      const rows = await tx
        .select({
          productId: stockReservations.productId,
          reservedTotal: sql<number>`COALESCE(SUM(${stockReservations.quantity}), 0)::int`,
        })
        .from(stockReservations)
        .innerJoin(products, eq(stockReservations.productId, products.id))
        .where(
          and(
            inArray(stockReservations.productId, validIds),
            eq(stockReservations.status, 'RESERVED'),
            eq(stockReservations.reservedPool, products.saleMode),
            gt(stockReservations.expiresAt, now),
          ),
        )
        .groupBy(stockReservations.productId);

      const map: Record<string, number> = {};
      for (const row of rows) {
        map[row.productId] = Number(row.reservedTotal) || 0;
      }
      return map;
    },

    async getPromotionUsageCounts(
      promotionIds: readonly string[],
      customerKeyHash: string,
      now: Date,
    ): Promise<Record<string, PromotionUsageCounts>> {
      const validIds = Array.from(new Set(promotionIds)).filter((id) =>
        UUID_REGEX.test(id),
      );
      if (validIds.length === 0) {
        return {};
      }

      const nowIso = now.toISOString();
      const rows = await tx
        .select({
          promotionId: promotionRedemptions.promotionId,
          activeReservedCount: sql<number>`COALESCE(SUM(CASE WHEN ${promotionRedemptions.status} = 'RESERVED' AND ${promotionRedemptions.expiresAt} > ${nowIso}::timestamptz THEN 1 ELSE 0 END), 0)::int`,
          confirmedCount: sql<number>`COALESCE(SUM(CASE WHEN ${promotionRedemptions.status} = 'CONFIRMED' THEN 1 ELSE 0 END), 0)::int`,
          customerUsedCount: sql<number>`COALESCE(SUM(CASE WHEN ${promotionRedemptions.customerKeyHash} = ${customerKeyHash} AND (${promotionRedemptions.status} = 'CONFIRMED' OR (${promotionRedemptions.status} = 'RESERVED' AND ${promotionRedemptions.expiresAt} > ${nowIso}::timestamptz)) THEN 1 ELSE 0 END), 0)::int`,
        })
        .from(promotionRedemptions)
        .where(
          and(
            inArray(promotionRedemptions.promotionId, validIds),
            inArray(promotionRedemptions.status, ['RESERVED', 'CONFIRMED']),
          ),
        )
        .groupBy(promotionRedemptions.promotionId);

      const map: Record<string, PromotionUsageCounts> = {};
      for (const row of rows) {
        map[row.promotionId] = {
          activeReservedCount: Number(row.activeReservedCount) || 0,
          confirmedCount: Number(row.confirmedCount) || 0,
          customerUsedCount: Number(row.customerUsedCount) || 0,
        };
      }
      return map;
    },

    async findActiveShippingZonesWithRates(): Promise<ShippingZoneWithRatesRecord[]> {
      const zoneRows = await tx
        .select()
        .from(shippingZones)
        .where(eq(shippingZones.isActive, true))
        .orderBy(asc(shippingZones.sortOrder), asc(shippingZones.code));

      if (zoneRows.length === 0) {
        return [];
      }

      const zoneIds = zoneRows.map((zone) => zone.id);
      const rateRows = await tx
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

    async findStoreSettings(): Promise<StoreSettingsRow | null> {
      const rows = await tx
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.id, 1))
        .limit(1);
      return rows[0] ?? null;
    },

    async insertCheckoutIntent(
      input: InsertCheckoutIntentRecord,
    ): Promise<{ id: string }> {
      const [inserted] = await tx
        .insert(checkoutIntents)
        .values({
          checkoutSessionTokenHash: input.checkoutSessionTokenHash,
          recoveryTokenHash: input.recoveryTokenHash,
          userId: input.userId,
          guestEmail: input.guestEmail,
          customerKeyHash: input.customerKeyHash,
          status: 'INITIATED',
          orderType: input.orderType,
          consolidatedShipWindow: input.consolidatedShipWindow,
          paymentIntentId: null,
          cgvAcceptedAt: input.cgvAcceptedAt,
          shippingZoneCode: input.shippingZoneCode,
          shippingCarrierMethod: input.shippingCarrierMethod,
          shippingRateId: input.shippingRateId,
          promoCode: input.promoCode,
          promotionId: input.promotionId,
          subtotalCents: input.subtotalCents,
          autoDiscountCents: input.autoDiscountCents,
          promoDiscountCents: input.promoDiscountCents,
          totalDiscountCents: input.totalDiscountCents,
          shippingCents: input.shippingCents,
          customsSurchargeCents: input.customsSurchargeCents,
          shippingTotalCents: input.shippingTotalCents,
          totalTtcCents: input.totalTtcCents,
          totalHtCents: input.totalHtCents,
          vatCents: input.vatCents,
          vatEnabled: input.vatEnabled,
          vatRateBps: input.vatRateBps,
          vatMention: input.vatMention,
          currency: input.currency,
          itemsSnapshotJson: input.itemsSnapshotJson,
          customerSnapshotJson: input.customerSnapshotJson,
          shippingSnapshotJson: input.shippingSnapshotJson,
          pricingSnapshotJson: input.pricingSnapshotJson,
          expiresAt: input.expiresAt,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .returning({ id: checkoutIntents.id });

      if (!inserted) {
        throw new Error('Failed to insert checkout_intent');
      }
      return inserted;
    },

    async insertStockReservations(
      records: readonly InsertStockReservationRecord[],
    ): Promise<void> {
      if (records.length === 0) {
        return;
      }
      await tx.insert(stockReservations).values(
        records.map((record) => ({
          checkoutIntentId: record.checkoutIntentId,
          productId: record.productId,
          checkoutSessionTokenHash: record.checkoutSessionTokenHash,
          reservedPool: record.reservedPool,
          quantity: record.quantity,
          status: 'RESERVED' as const,
          expiresAt: record.expiresAt,
          createdAt: record.now,
          updatedAt: record.now,
        })),
      );
    },

    async insertPromotionRedemptions(
      records: readonly InsertPromotionRedemptionRecord[],
    ): Promise<void> {
      if (records.length === 0) {
        return;
      }
      await tx.insert(promotionRedemptions).values(
        records.map((record) => ({
          promotionId: record.promotionId,
          checkoutIntentId: record.checkoutIntentId,
          orderId: null,
          checkoutSessionTokenHash: record.checkoutSessionTokenHash,
          customerKeyHash: record.customerKeyHash,
          discountCents: record.discountCents,
          status: 'RESERVED' as const,
          expiresAt: record.expiresAt,
          createdAt: record.now,
          updatedAt: record.now,
        })),
      );
    },
  };
}

export function createPgCheckoutRepository(): CheckoutRepository {
  return {
    async withTransaction<T>(
      fn: (tx: CheckoutReservationTransactionContext) => Promise<T>,
    ): Promise<T> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      return db.transaction(async (tx) => fn(createTxContext(tx)));
    },

    async releaseDraftBySessionTokenHash(
      sessionTokenHash: string,
      now: Date,
    ): Promise<ReleaseCheckoutDraftResult> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      return db.transaction(async (tx) => {
        await acquireSessionAdvisoryLock(tx, sessionTokenHash);
        return releaseSessionRowsInTx(tx, sessionTokenHash, now);
      });
    },

    async attachPaymentIntent(params: {
      checkoutIntentId: string;
      paymentIntentId: string;
      now: Date;
    }): Promise<boolean> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(params.checkoutIntentId)) {
        return false;
      }

      const updated = await db
        .update(checkoutIntents)
        .set({
          paymentIntentId: params.paymentIntentId,
          status: 'PAYMENT_CREATED',
          updatedAt: params.now,
        })
        .where(
          and(
            eq(checkoutIntents.id, params.checkoutIntentId),
            eq(checkoutIntents.status, 'INITIATED'),
          ),
        )
        .returning({ id: checkoutIntents.id });

      return updated.length > 0;
    },

    async releaseCheckoutIntentById(params: {
      checkoutIntentId: string;
      now: Date;
    }): Promise<boolean> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(params.checkoutIntentId)) {
        return false;
      }

      return db.transaction(async (tx) => {
        const [target] = await tx
          .select({
            id: checkoutIntents.id,
            sessionTokenHash: checkoutIntents.checkoutSessionTokenHash,
          })
          .from(checkoutIntents)
          .where(eq(checkoutIntents.id, params.checkoutIntentId))
          .limit(1);

        if (!target) {
          return false;
        }

        await acquireSessionAdvisoryLock(tx, target.sessionTokenHash);

        const releasedIntents = await tx
          .update(checkoutIntents)
          .set({
            status: 'RELEASED',
            releasedAt: params.now,
            updatedAt: params.now,
          })
          .where(
            and(
              eq(checkoutIntents.id, params.checkoutIntentId),
              inArray(checkoutIntents.status, ['INITIATED', 'PAYMENT_CREATED']),
            ),
          )
          .returning({ id: checkoutIntents.id });

        if (releasedIntents.length === 0) {
          return false;
        }

        await Promise.all([
          tx
            .update(stockReservations)
            .set({
              status: 'RELEASED',
              releasedAt: params.now,
              updatedAt: params.now,
            })
            .where(
              and(
                eq(stockReservations.checkoutIntentId, params.checkoutIntentId),
                eq(stockReservations.status, 'RESERVED'),
              ),
            ),
          tx
            .update(promotionRedemptions)
            .set({
              status: 'RELEASED',
              releasedAt: params.now,
              updatedAt: params.now,
            })
            .where(
              and(
                eq(promotionRedemptions.checkoutIntentId, params.checkoutIntentId),
                eq(promotionRedemptions.status, 'RESERVED'),
              ),
            ),
        ]);

        return true;
      });
    },

    async findLatestCheckoutIntentBySession(params: {
      sessionTokenHash: string;
      checkoutIntentId?: string | null;
    }): Promise<CheckoutIntentStatusRecord | null> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }

      const validIntentId =
        params.checkoutIntentId && UUID_REGEX.test(params.checkoutIntentId)
          ? params.checkoutIntentId
          : null;

      const whereClause = validIntentId
        ? and(
            eq(checkoutIntents.checkoutSessionTokenHash, params.sessionTokenHash),
            eq(checkoutIntents.id, validIntentId),
          )
        : eq(checkoutIntents.checkoutSessionTokenHash, params.sessionTokenHash);

      const rows = await db
        .select({
          id: checkoutIntents.id,
          status: checkoutIntents.status,
          paymentIntentId: checkoutIntents.paymentIntentId,
          orderType: checkoutIntents.orderType,
          consolidatedShipWindow: checkoutIntents.consolidatedShipWindow,
          totalTtcCents: checkoutIntents.totalTtcCents,
          currency: checkoutIntents.currency,
          expiresAt: checkoutIntents.expiresAt,
          confirmedAt: checkoutIntents.confirmedAt,
          releasedAt: checkoutIntents.releasedAt,
        })
        .from(checkoutIntents)
        .where(whereClause)
        .orderBy(desc(checkoutIntents.createdAt))
        .limit(1);

      const row = rows[0];
      if (!row) {
        return null;
      }

      return {
        id: row.id,
        status: row.status,
        paymentIntentId: row.paymentIntentId,
        orderType: row.orderType,
        consolidatedShipWindow: row.consolidatedShipWindow,
        totalTtcCents: row.totalTtcCents,
        currency: 'eur',
        expiresAt: row.expiresAt,
        confirmedAt: row.confirmedAt,
        releasedAt: row.releasedAt,
      };
    },
  };
}

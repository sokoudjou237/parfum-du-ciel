import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import {
  categories,
  checkoutIntents,
  orderItems,
  orders,
  paymentIncidents,
  rateLimits,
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
  webhookEvents,
  type PromotionRow,
  type ShippingRateRow,
  type StoreSettingsRow,
} from '@/db/schema';
import { resolveMediaUrl } from '@/lib/media-url';
import type {
  AdminDashboardRawData,
  CheckoutIntentStatusRecord,
  CheckoutRepository,
  ExpiredCheckoutIntentRecord,
  OpenRefundIncidentRecord,
  CheckoutReservationTransactionContext,
  InsertCheckoutIntentRecord,
  InsertPromotionRedemptionRecord,
  InsertStockReservationRecord,
  IntentEmailRecord,
  OrderEmailRecord,
  LowStockCrossing,
  ProcessPaymentWebhookInput,
  ProcessPaymentWebhookResult,
  PromotionUsageCounts,
  RecoveryIntentRecord,
  ReleaseCheckoutDraftResult,
  ResolvePaymentIncidentInput,
  TrackingLookupKey,
  AccountOrderRecord,
  TrackingOrderRecord,
} from '@/modules/checkout-orders';
import type {
  CartProductRecord,
  PromotionWithTargetsRecord,
  ShippingZoneWithRatesRecord,
} from '@/modules/pricing-shipping';
import { getDb, getPgClient } from './index';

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

async function processPaymentWebhookInTx(
  tx: DrizzleTx,
  input: ProcessPaymentWebhookInput,
): Promise<ProcessPaymentWebhookResult> {
  const { now } = input;

  const journal = async (outcome: string): Promise<void> => {
    await tx
      .update(webhookEvents)
      .set({ outcome })
      .where(
        and(
          eq(webhookEvents.provider, input.provider),
          eq(webhookEvents.eventId, input.eventId),
        ),
      );
  };

  const inserted = await tx
    .insert(webhookEvents)
    .values({
      provider: input.provider,
      eventId: input.eventId,
      eventType: input.eventType,
      paymentIntentId: input.paymentIntentId,
      processedAt: now,
    })
    .onConflictDoNothing({ target: [webhookEvents.provider, webhookEvents.eventId] })
    .returning({ id: webhookEvents.id });

  if (inserted.length === 0) {
    return { outcome: 'DUPLICATE' };
  }

  const [probe] = await tx
    .select({ id: checkoutIntents.id })
    .from(checkoutIntents)
    .where(eq(checkoutIntents.paymentIntentId, input.paymentIntentId))
    .limit(1);

  if (!probe) {
    await journal('IGNORED_NO_INTENT');
    return { outcome: 'IGNORED_NO_INTENT' };
  }

  // Lock order: products (sorted by id) first, then the intent row.
  const probeReservations = await tx
    .select({ productId: stockReservations.productId })
    .from(stockReservations)
    .where(eq(stockReservations.checkoutIntentId, probe.id));
  const productIds = Array.from(new Set(probeReservations.map((r) => r.productId))).sort(
    (a, b) => a.localeCompare(b),
  );

  const lockedProducts =
    input.action === 'CONFIRM' && productIds.length > 0
      ? await tx
          .select({
            id: products.id,
            title: products.title,
            lowStockThreshold: products.lowStockThreshold,
            stockQuantity: products.stockQuantity,
            preorderSoldCount: products.preorderSoldCount,
            preorderQuota: products.preorderQuota,
          })
          .from(products)
          .where(inArray(products.id, productIds))
          .orderBy(asc(products.id))
          .for('update')
      : [];

  const [intent] = await tx
    .select()
    .from(checkoutIntents)
    .where(eq(checkoutIntents.id, probe.id))
    .limit(1)
    .for('update');

  if (!intent) {
    await journal('IGNORED_NO_INTENT');
    return { outcome: 'IGNORED_NO_INTENT' };
  }

  if (input.action === 'RELEASE') {
    if (intent.status !== 'INITIATED' && intent.status !== 'PAYMENT_CREATED') {
      await journal('IGNORED_INELIGIBLE');
      return { outcome: 'IGNORED_INELIGIBLE' };
    }
    await tx
      .update(stockReservations)
      .set({ status: 'RELEASED', releasedAt: now, updatedAt: now })
      .where(
        and(
          eq(stockReservations.checkoutIntentId, intent.id),
          eq(stockReservations.status, 'RESERVED'),
        ),
      );
    await tx
      .update(promotionRedemptions)
      .set({ status: 'RELEASED', releasedAt: now, updatedAt: now })
      .where(
        and(
          eq(promotionRedemptions.checkoutIntentId, intent.id),
          eq(promotionRedemptions.status, 'RESERVED'),
        ),
      );
    await tx
      .update(checkoutIntents)
      .set({ status: 'RELEASED', releasedAt: now, updatedAt: now })
      .where(eq(checkoutIntents.id, intent.id));
    await journal('RELEASED');
    return { outcome: 'RELEASED', checkoutIntentId: intent.id };
  }

  // CONFIRM (on-time, or late 3DS2 / retry after failure)
  const wasLate = intent.status === 'EXPIRED' || intent.status === 'RELEASED';
  if (intent.status !== 'PAYMENT_CREATED' && !wasLate) {
    await journal('IGNORED_INELIGIBLE');
    return { outcome: 'IGNORED_INELIGIBLE' };
  }

  const reservations = await tx
    .select()
    .from(stockReservations)
    .where(
      wasLate
        ? and(
            eq(stockReservations.checkoutIntentId, intent.id),
            inArray(stockReservations.status, ['RELEASED', 'EXPIRED']),
          )
        : and(
            eq(stockReservations.checkoutIntentId, intent.id),
            eq(stockReservations.status, 'RESERVED'),
          ),
    );

  if (reservations.length === 0) {
    await journal('IGNORED_INELIGIBLE');
    return { outcome: 'IGNORED_INELIGIBLE' };
  }

  // Amount / currency control has priority over any stock tie-breaker.
  if (
    input.amountReceived === null ||
    input.amountReceived !== intent.totalTtcCents ||
    input.currency !== intent.currency
  ) {
    await tx.insert(paymentIncidents).values({
      kind: 'AMOUNT_MISMATCH',
      paymentIntentId: input.paymentIntentId,
      checkoutIntentId: intent.id,
      details: { eventId: input.eventId },
      createdAt: now,
    });
    await journal('IGNORED_AMOUNT_MISMATCH');
    return { outcome: 'IGNORED_AMOUNT_MISMATCH' };
  }

  // Residual stock = pool capacity - active (non expired) reservations of OTHER intents.
  const othersRows = await tx
    .select({
      productId: stockReservations.productId,
      reservedPool: stockReservations.reservedPool,
      total: sql<number>`COALESCE(SUM(${stockReservations.quantity}), 0)::int`,
    })
    .from(stockReservations)
    .where(
      and(
        inArray(stockReservations.productId, productIds),
        eq(stockReservations.status, 'RESERVED'),
        gt(stockReservations.expiresAt, now),
        sql`${stockReservations.checkoutIntentId} <> ${intent.id}`,
      ),
    )
    .groupBy(stockReservations.productId, stockReservations.reservedPool);
  const othersByKey = new Map(
    othersRows.map((r) => [`${r.productId}:${r.reservedPool}`, Number(r.total)]),
  );
  const neededByKey = new Map<string, number>();
  for (const r of reservations) {
    const key = `${r.productId}:${r.reservedPool}`;
    neededByKey.set(key, (neededByKey.get(key) ?? 0) + r.quantity);
  }
  const productById = new Map(lockedProducts.map((p) => [p.id, p]));
  let sufficient = true;
  for (const [key, needed] of neededByKey) {
    const [productId, pool] = key.split(':') as [string, 'CLASSIC' | 'PREORDER'];
    const product = productById.get(productId);
    if (!product) {
      sufficient = false;
      break;
    }
    const capacity =
      pool === 'CLASSIC'
        ? product.stockQuantity
        : Math.max(0, product.preorderQuota - product.preorderSoldCount);
    if (capacity - (othersByKey.get(key) ?? 0) < needed) {
      sufficient = false;
      break;
    }
  }

  if (!sufficient) {
    // Never touch physical quantities; refund after commit (idempotent).
    await tx
      .update(stockReservations)
      .set({ status: 'RELEASED', releasedAt: now, updatedAt: now })
      .where(
        and(
          eq(stockReservations.checkoutIntentId, intent.id),
          eq(stockReservations.status, 'RESERVED'),
        ),
      );
    await tx
      .update(promotionRedemptions)
      .set({ status: 'RELEASED', releasedAt: now, updatedAt: now })
      .where(
        and(
          eq(promotionRedemptions.checkoutIntentId, intent.id),
          eq(promotionRedemptions.status, 'RESERVED'),
        ),
      );
    const refundedStatus = wasLate ? 'EXPIRED_REFUNDED' : 'OVERSOLD_REFUNDED';
    await tx
      .update(checkoutIntents)
      .set({ status: refundedStatus, updatedAt: now })
      .where(eq(checkoutIntents.id, intent.id));
    const idempotencyKey = `refund-${intent.id}`;
    const [incident] = await tx
      .insert(paymentIncidents)
      .values({
        kind: 'REFUND_PENDING',
        paymentIntentId: input.paymentIntentId,
        checkoutIntentId: intent.id,
        status: 'OPEN',
        details: {
          eventId: input.eventId,
          amountCents: input.amountReceived,
          idempotencyKey,
        },
        createdAt: now,
      })
      .returning({ id: paymentIncidents.id });
    await journal(refundedStatus);
    return {
      outcome: refundedStatus,
      refund: {
        paymentIntentId: input.paymentIntentId,
        amountCents: input.amountReceived,
        idempotencyKey,
        incidentId: incident!.id,
        checkoutIntentId: intent.id,
      },
      checkoutIntentId: intent.id,
    };
  }

  const lowStock: LowStockCrossing[] = [];
  const poolAvailable = (
    product: { stockQuantity: number; preorderQuota: number; preorderSoldCount: number },
    pool: 'CLASSIC' | 'PREORDER',
  ): number =>
    pool === 'CLASSIC'
      ? product.stockQuantity
      : Math.max(0, product.preorderQuota - product.preorderSoldCount);
  // Same product and pool on several reservation rows: crossing is evaluated once per pool.
  const crossingTotals = new Map<string, number>();
  for (const reservation of reservations) {
    const key = `${reservation.productId}:${reservation.reservedPool}`;
    crossingTotals.set(key, (crossingTotals.get(key) ?? 0) + reservation.quantity);
  }
  for (const [key, quantity] of [...crossingTotals].sort(([a], [b]) => a.localeCompare(b))) {
    const [productId, pool] = key.split(':') as [string, 'CLASSIC' | 'PREORDER'];
    const product = productById.get(productId);
    if (!product) {
      continue;
    }
    const previousAvailable = poolAvailable(product, pool);
    const nextAvailable = poolAvailable(
      pool === 'CLASSIC'
        ? { ...product, stockQuantity: product.stockQuantity - quantity }
        : { ...product, preorderSoldCount: product.preorderSoldCount + quantity },
      pool,
    );
    if (
      previousAvailable > product.lowStockThreshold &&
      nextAvailable <= product.lowStockThreshold
    ) {
      lowStock.push({
        productId,
        title: product.title,
        pool,
        remaining: nextAvailable,
        threshold: product.lowStockThreshold,
      });
    }
  }

  for (const reservation of [...reservations].sort((a, b) =>
    a.productId.localeCompare(b.productId),
  )) {
    if (reservation.reservedPool === 'CLASSIC') {
      await tx
        .update(products)
        .set({
          stockQuantity: sql`${products.stockQuantity} - ${reservation.quantity}`,
          updatedAt: now,
        })
        .where(eq(products.id, reservation.productId));
    } else {
      await tx
        .update(products)
        .set({
          preorderSoldCount: sql`${products.preorderSoldCount} + ${reservation.quantity}`,
          updatedAt: now,
        })
        .where(eq(products.id, reservation.productId));
    }
  }

  const hasPreorder = reservations.some((r) => r.reservedPool === 'PREORDER');
  let order: { id: string; orderNumber: string } | undefined;
  for (let attempt = 0; attempt < 5 && !order; attempt += 1) {
    const candidateOrderNumber = input.generateOrderNumber(now);
    const [created] = await tx
      .insert(orders)
      .values({
        orderNumber: candidateOrderNumber,
        checkoutIntentId: intent.id,
        userId: intent.userId,
        guestEmail: intent.guestEmail,
        status: hasPreorder ? 'PREORDER_PAID' : 'PAID',
        orderType: intent.orderType,
        consolidatedShipWindow: intent.consolidatedShipWindow,
        paymentIntentId: input.paymentIntentId,
        trackingTokenHash: input.computeTrackingTokenHash(candidateOrderNumber),
        shippingZoneCode: intent.shippingZoneCode,
        shippingCarrierMethod: intent.shippingCarrierMethod,
        promoCode: intent.promoCode,
        subtotalCents: intent.subtotalCents,
        autoDiscountCents: intent.autoDiscountCents,
        promoDiscountCents: intent.promoDiscountCents,
        totalDiscountCents: intent.totalDiscountCents,
        shippingCents: intent.shippingCents,
        customsSurchargeCents: intent.customsSurchargeCents,
        shippingTotalCents: intent.shippingTotalCents,
        totalTtcCents: intent.totalTtcCents,
        totalHtCents: intent.totalHtCents,
        vatCents: intent.vatCents,
        vatEnabled: intent.vatEnabled,
        vatRateBps: intent.vatRateBps,
        vatMention: intent.vatMention,
        currency: intent.currency,
        customerSnapshotJson: intent.customerSnapshotJson,
        shippingSnapshotJson: intent.shippingSnapshotJson,
        pricingSnapshotJson: intent.pricingSnapshotJson,
        paidAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: orders.orderNumber })
      .returning({ id: orders.id, orderNumber: orders.orderNumber });
    order = created;
  }
  if (!order) {
    throw new Error('Unable to allocate a unique order number');
  }

  const poolByProduct = new Map(reservations.map((r) => [r.productId, r.reservedPool]));
  if (intent.itemsSnapshotJson.length > 0) {
    await tx.insert(orderItems).values(
      intent.itemsSnapshotJson.map((item) => ({
        orderId: order.id,
        productId: item.productId,
        slug: item.slug,
        sku: item.sku,
        title: item.title,
        unitPriceCents: item.unitPriceCents,
        quantity: item.quantity,
        reservedPool: poolByProduct.get(item.productId) ?? item.reservedPool,
        shipWindow: item.shipWindow,
        weightGrams: item.weightGrams,
        shippingFormat: item.shippingFormat,
        lineSubtotalCents: item.lineSubtotalCents,
        lineAutoDiscountCents: item.lineAutoDiscountCents,
        linePromoDiscountCents: item.linePromoDiscountCents,
        lineTotalCents: item.lineTotalCents,
        createdAt: now,
      })),
    );
  }

  const reservationStatuses: Array<'RESERVED' | 'RELEASED' | 'EXPIRED'> = wasLate
    ? ['RELEASED', 'EXPIRED']
    : ['RESERVED'];
  await tx
    .update(stockReservations)
    .set({ status: 'CONFIRMED', updatedAt: now })
    .where(
      and(
        eq(stockReservations.checkoutIntentId, intent.id),
        inArray(stockReservations.status, reservationStatuses),
      ),
    );
  await tx
    .update(promotionRedemptions)
    .set({ status: 'CONFIRMED', orderId: order.id, confirmedAt: now, updatedAt: now })
    .where(
      and(
        eq(promotionRedemptions.checkoutIntentId, intent.id),
        inArray(promotionRedemptions.status, reservationStatuses),
      ),
    );
  await tx
    .update(checkoutIntents)
    .set({
      status: wasLate ? 'EXPIRED_RECOVERY_CONFIRMED' : 'CONFIRMED',
      confirmedAt: now,
      updatedAt: now,
    })
    .where(eq(checkoutIntents.id, intent.id));

  const outcome = wasLate ? 'RECOVERED' : 'ORDER_CREATED';
  await journal(outcome);
  return {
    outcome,
    orderId: order.id,
    orderNumber: order.orderNumber,
    checkoutIntentId: intent.id,
    ...(lowStock.length > 0 ? { lowStock } : {}),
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
          id: input.id,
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

    async processPaymentWebhook(
      input: ProcessPaymentWebhookInput,
    ): Promise<ProcessPaymentWebhookResult> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      return db.transaction(async (tx) => processPaymentWebhookInTx(tx, input));
    },

    async resolvePaymentIncident(input: ResolvePaymentIncidentInput): Promise<void> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      await db.transaction(async (tx) => {
        const [row] = await tx
          .select({ details: paymentIncidents.details })
          .from(paymentIncidents)
          .where(eq(paymentIncidents.id, input.incidentId))
          .limit(1)
          .for('update');
        if (!row) {
          return;
        }
        await tx
          .update(paymentIncidents)
          .set({
            status: input.status,
            ...(input.kind ? { kind: input.kind } : {}),
            details: { ...(row.details ?? {}), ...(input.details ?? {}) },
            resolvedAt: input.status === 'RESOLVED' ? input.now : null,
          })
          .where(eq(paymentIncidents.id, input.incidentId));
      });
    },

    async runWithCronLock<T>(
      fn: () => Promise<T>,
    ): Promise<{ acquired: boolean; value?: T }> {
      const client = getPgClient();
      if (!client) {
        throw new Error('DATABASE_URL is not configured');
      }
      // Session-level advisory lock: acquire and release on the same reserved connection.
      const reserved = await client.reserve();
      try {
        const rows = await reserved`
          SELECT pg_try_advisory_lock(hashtext('cron_expire_reservations')) AS locked
        `;
        if (rows[0]?.locked !== true) {
          return { acquired: false };
        }
        try {
          return { acquired: true, value: await fn() };
        } finally {
          try {
            await reserved`
              SELECT pg_advisory_unlock(hashtext('cron_expire_reservations'))
            `;
          } catch {
            console.error('[checkout-orders] cron advisory unlock failed');
            try {
              await reserved`SELECT pg_advisory_unlock_all()`;
            } catch {
              console.error('[checkout-orders] cron advisory unlock_all failed');
            }
          }
        }
      } finally {
        reserved.release();
      }
    },

    async expireDueCheckoutIntents(params: {
      now: Date;
      limit: number;
    }): Promise<ExpiredCheckoutIntentRecord[]> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      const { now } = params;
      return db.transaction(async (tx) => {
        const due = await tx
          .select({
            id: checkoutIntents.id,
            paymentIntentId: checkoutIntents.paymentIntentId,
          })
          .from(checkoutIntents)
          .where(
            and(
              inArray(checkoutIntents.status, ['INITIATED', 'PAYMENT_CREATED']),
              lte(checkoutIntents.expiresAt, now),
            ),
          )
          .orderBy(asc(checkoutIntents.expiresAt))
          .limit(params.limit)
          .for('update', { skipLocked: true });
        if (due.length === 0) {
          return [];
        }
        const ids = due.map((row) => row.id);
        await tx
          .update(stockReservations)
          .set({ status: 'EXPIRED', updatedAt: now })
          .where(
            and(
              inArray(stockReservations.checkoutIntentId, ids),
              eq(stockReservations.status, 'RESERVED'),
            ),
          );
        await tx
          .update(promotionRedemptions)
          .set({ status: 'EXPIRED', updatedAt: now })
          .where(
            and(
              inArray(promotionRedemptions.checkoutIntentId, ids),
              eq(promotionRedemptions.status, 'RESERVED'),
            ),
          );
        await tx
          .update(checkoutIntents)
          .set({ status: 'EXPIRED', updatedAt: now })
          .where(inArray(checkoutIntents.id, ids));
        return due;
      });
    },

    async purgeEphemeralData(params: {
      now: Date;
      intentsCreatedBefore: Date;
    }): Promise<{ purgedRateLimits: number; purgedIntents: number }> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      const limits = await db
        .delete(rateLimits)
        .where(lte(rateLimits.expiresAt, params.now))
        .returning({ key: rateLimits.key });
      const intents = await db
        .delete(checkoutIntents)
        .where(
          and(
            inArray(checkoutIntents.status, ['INITIATED', 'EXPIRED', 'RELEASED']),
            lte(checkoutIntents.createdAt, params.intentsCreatedBefore),
          ),
        )
        .returning({ id: checkoutIntents.id });
      return { purgedRateLimits: limits.length, purgedIntents: intents.length };
    },

    async listOpenRefundIncidents(params: {
      createdBefore: Date;
      limit: number;
    }): Promise<OpenRefundIncidentRecord[]> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      const rows = await db
        .select({
          id: paymentIncidents.id,
          paymentIntentId: paymentIncidents.paymentIntentId,
          details: paymentIncidents.details,
          checkoutIntentId: paymentIncidents.checkoutIntentId,
        })
        .from(paymentIncidents)
        .where(
          and(
            eq(paymentIncidents.status, 'OPEN'),
            inArray(paymentIncidents.kind, ['REFUND_PENDING', 'REFUND_FAILED']),
            lte(paymentIncidents.createdAt, params.createdBefore),
          ),
        )
        .orderBy(asc(paymentIncidents.createdAt))
        .limit(params.limit);
      const result: OpenRefundIncidentRecord[] = [];
      for (const row of rows) {
        const amountCents = row.details?.amountCents;
        const idempotencyKey = row.details?.idempotencyKey;
        if (
          !row.paymentIntentId ||
          typeof amountCents !== 'number' ||
          typeof idempotencyKey !== 'string'
        ) {
          continue;
        }
        result.push({
          incidentId: row.id,
          paymentIntentId: row.paymentIntentId,
          amountCents,
          idempotencyKey,
          checkoutIntentId: row.checkoutIntentId ?? null,
        });
      }
      return result;
    },

    async setOrderReceiptUrl(params: {
      orderId: string;
      receiptUrl: string;
    }): Promise<boolean> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(params.orderId)) {
        return false;
      }
      const updated = await db
        .update(orders)
        .set({ receiptUrl: params.receiptUrl })
        .where(and(eq(orders.id, params.orderId), isNull(orders.receiptUrl)))
        .returning({ id: orders.id });
      return updated.length > 0;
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

    async findOrderForTracking(key: TrackingLookupKey): Promise<TrackingOrderRecord | null> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      const where =
        'orderNumber' in key
          ? eq(orders.orderNumber, key.orderNumber)
          : eq(orders.trackingTokenHash, key.trackingTokenHash);
      const [order] = await db.select().from(orders).where(where).limit(1);
      if (!order) {
        return null;
      }
      const lines = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id))
        .orderBy(asc(orderItems.createdAt), asc(orderItems.title));
      const customer = order.customerSnapshotJson;
      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        orderType: order.orderType,
        consolidatedShipWindow: order.consolidatedShipWindow,
        guestEmail: order.guestEmail,
        customerEmail: customer.email,
        firstName: customer.firstName,
        lastName: customer.lastName,
        addressLine1: customer.addressLine1,
        addressLine2: customer.addressLine2,
        postalCode: customer.postalCode,
        city: customer.city,
        countryCode: customer.countryCode,
        carrierMethod: order.shippingCarrierMethod,
        shippingLabel: order.shippingSnapshotJson.label,
        paymentIntentId: order.paymentIntentId,
        receiptUrl: order.receiptUrl,
        totalTtcCents: order.totalTtcCents,
        paidAt: order.paidAt,
        lines: lines.map((line) => ({
          title: line.title,
          quantity: line.quantity,
          lineTotalCents: line.lineTotalCents,
          reservedPool: line.reservedPool,
          shipWindow: line.shipWindow,
        })),
      };
    },

    async listOrdersForUser(userId: string): Promise<AccountOrderRecord[]> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(userId)) {
        return [];
      }
      const rows = await db
        .select({
          orderNumber: orders.orderNumber,
          status: orders.status,
          orderType: orders.orderType,
          totalTtcCents: orders.totalTtcCents,
          paidAt: orders.paidAt,
          receiptUrl: orders.receiptUrl,
        })
        .from(orders)
        .where(eq(orders.userId, userId))
        .orderBy(desc(orders.paidAt), desc(orders.createdAt))
        .limit(200);
      return rows;
    },

    async findOrderEmailData(orderId: string): Promise<OrderEmailRecord | null> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(orderId)) {
        return null;
      }
      const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!order) {
        return null;
      }
      const lines = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, orderId))
        .orderBy(asc(orderItems.createdAt), asc(orderItems.title));
      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        guestEmail: order.guestEmail,
        firstName: order.customerSnapshotJson.firstName,
        orderType: order.orderType,
        consolidatedShipWindow: order.consolidatedShipWindow,
        shippingZoneCode: order.shippingZoneCode,
        shippingLabel: order.shippingSnapshotJson.label,
        totalDiscountCents: order.totalDiscountCents,
        shippingTotalCents: order.shippingTotalCents,
        totalTtcCents: order.totalTtcCents,
        vatEnabled: order.vatEnabled,
        vatCents: order.vatCents,
        vatMention: order.vatMention,
        receiptUrl: order.receiptUrl,
        lines: lines.map((line) => ({
          title: line.title,
          quantity: line.quantity,
          lineTotalCents: line.lineTotalCents,
          reservedPool: line.reservedPool,
          shipWindow: line.shipWindow,
        })),
      };
    },

    async findIntentEmailData(checkoutIntentId: string): Promise<IntentEmailRecord | null> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(checkoutIntentId)) {
        return null;
      }
      const [row] = await db
        .select({
          id: checkoutIntents.id,
          guestEmail: checkoutIntents.guestEmail,
          customer: checkoutIntents.customerSnapshotJson,
          totalTtcCents: checkoutIntents.totalTtcCents,
          paymentIntentId: checkoutIntents.paymentIntentId,
        })
        .from(checkoutIntents)
        .where(eq(checkoutIntents.id, checkoutIntentId))
        .limit(1);
      if (!row) {
        return null;
      }
      return {
        checkoutIntentId: row.id,
        guestEmail: row.guestEmail,
        firstName: row.customer.firstName,
        totalTtcCents: row.totalTtcCents,
        paymentIntentId: row.paymentIntentId,
      };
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

    async findRecoveryIntentByTokenHash(
      recoveryTokenHash: string,
    ): Promise<RecoveryIntentRecord | null> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      const rows = await db
        .select({
          status: checkoutIntents.status,
          itemsSnapshot: checkoutIntents.itemsSnapshotJson,
          customerSnapshot: checkoutIntents.customerSnapshotJson,
          promoCode: checkoutIntents.promoCode,
        })
        .from(checkoutIntents)
        .where(eq(checkoutIntents.recoveryTokenHash, recoveryTokenHash))
        .limit(1);
      const row = rows[0];
      if (!row) {
        return null;
      }
      return {
        status: row.status,
        itemsSnapshot: row.itemsSnapshot,
        customerSnapshot: row.customerSnapshot,
        promoCode: row.promoCode,
      };
    },

    async findAdminDashboardSummary(now: Date): Promise<AdminDashboardRawData> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }

      const startOfParisDay = sql`(date_trunc('day', timezone('Europe/Paris', ${now.toISOString()}::timestamptz)) AT TIME ZONE 'Europe/Paris')`;
      const endOfParisDay = sql`(${startOfParisDay} + interval '1 day')`;

      const [orderSummaryRows, activeIntentRows, activeReservedRows, activeProductRows] =
        await Promise.all([
          db
            .select({
              ordersTodayCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} NOT IN ('CANCELED', 'REFUNDED') AND ${orders.paidAt} >= ${startOfParisDay} AND ${orders.paidAt} < ${endOfParisDay})::int`,
              ordersTodayRevenueCents: sql<number>`COALESCE(SUM(${orders.totalTtcCents}) FILTER (WHERE ${orders.status} NOT IN ('CANCELED', 'REFUNDED') AND ${orders.paidAt} >= ${startOfParisDay} AND ${orders.paidAt} < ${endOfParisDay}), 0)::int`,
              pendingPreordersCount: sql<number>`COUNT(*) FILTER (WHERE ${orders.status} = 'PREORDER_PAID')::int`,
            })
            .from(orders),
          db
            .select({
              activeReservationIntentsCount: sql<number>`COUNT(DISTINCT ${stockReservations.checkoutIntentId})::int`,
            })
            .from(stockReservations)
            .innerJoin(products, eq(stockReservations.productId, products.id))
            .where(
              and(
                isNull(products.deletedAt),
                eq(products.isActive, true),
                eq(stockReservations.status, 'RESERVED'),
                eq(stockReservations.reservedPool, products.saleMode),
                gt(stockReservations.expiresAt, now),
              ),
            ),
          db
            .select({
              productId: stockReservations.productId,
              reservedTotal: sql<number>`COALESCE(SUM(${stockReservations.quantity}), 0)::int`,
            })
            .from(stockReservations)
            .innerJoin(products, eq(stockReservations.productId, products.id))
            .where(
              and(
                isNull(products.deletedAt),
                eq(products.isActive, true),
                eq(stockReservations.status, 'RESERVED'),
                eq(stockReservations.reservedPool, products.saleMode),
                gt(stockReservations.expiresAt, now),
              ),
            )
            .groupBy(stockReservations.productId),
          db
            .select({
              id: products.id,
              slug: products.slug,
              sku: products.sku,
              title: products.title,
              saleMode: products.saleMode,
              stockQuantity: products.stockQuantity,
              preorderQuota: products.preorderQuota,
              preorderSoldCount: products.preorderSoldCount,
              preorderShipWindow: products.preorderShipWindow,
              lowStockThreshold: products.lowStockThreshold,
            })
            .from(products)
            .where(and(eq(products.isActive, true), isNull(products.deletedAt)))
            .orderBy(asc(products.sortOrder), asc(products.title)),
        ]);

      const activeReservedByProductId: Record<string, number> = {};
      for (const row of activeReservedRows) {
        activeReservedByProductId[row.productId] = Number(row.reservedTotal) || 0;
      }

      const summary = orderSummaryRows[0];
      return {
        ordersTodayCount: Number(summary?.ordersTodayCount) || 0,
        ordersTodayRevenueCents: Number(summary?.ordersTodayRevenueCents) || 0,
        pendingPreordersCount: Number(summary?.pendingPreordersCount) || 0,
        activeReservationIntentsCount:
          Number(activeIntentRows[0]?.activeReservationIntentsCount) || 0,
        activeReservedByProductId,
        activeProducts: activeProductRows,
      };
    },
  };
}

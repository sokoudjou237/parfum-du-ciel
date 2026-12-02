import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import {
  categories,
  orderItems,
  orders,
  productCategories,
  products,
  stockAdjustments,
  stockReservations,
  users,
  type ProductRow,
} from '@/db/schema';
import {
  computeFreeSurplusFromArrival,
  computeProductAvailability,
  InventoryGuardrailError,
  type AdminProductInventoryContext,
  type AdminStockOperationInput,
  type AdminStockOperationPersistenceResult,
  type InventoryRepository,
  type StockAdjustmentHistoryItem,
} from '@/modules/inventory';
import { getDb } from './index';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DbOrTx = NonNullable<ReturnType<typeof getDb>>;

async function loadPendingPreorderOwedMap(
  runner: DbOrTx,
  productIds: readonly string[],
): Promise<Record<string, number>> {
  const validIds = Array.from(new Set(productIds)).filter((id) => UUID_REGEX.test(id));
  if (validIds.length === 0) {
    return {};
  }

  const rows = await runner
    .select({
      productId: orderItems.productId,
      owedTotal: sql<number>`COALESCE(SUM(${orderItems.quantity}), 0)::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(
      and(
        inArray(orderItems.productId, validIds),
        eq(orderItems.reservedPool, 'PREORDER'),
        eq(orders.status, 'PREORDER_PAID'),
      ),
    )
    .groupBy(orderItems.productId);

  const map: Record<string, number> = {};
  for (const row of rows) {
    if (row.productId) {
      map[row.productId] = Number(row.owedTotal) || 0;
    }
  }
  return map;
}

async function loadActiveReservationsByPool(
  runner: DbOrTx,
  productId: string,
  now: Date,
): Promise<{ activeClassicReserved: number; activePreorderReserved: number }> {
  const rows = await runner
    .select({
      reservedPool: stockReservations.reservedPool,
      reservedTotal: sql<number>`COALESCE(SUM(${stockReservations.quantity}), 0)::int`,
    })
    .from(stockReservations)
    .where(
      and(
        eq(stockReservations.productId, productId),
        eq(stockReservations.status, 'RESERVED'),
        gt(stockReservations.expiresAt, now),
      ),
    )
    .groupBy(stockReservations.reservedPool);

  let activeClassicReserved = 0;
  let activePreorderReserved = 0;
  for (const row of rows) {
    const qty = Number(row.reservedTotal) || 0;
    if (row.reservedPool === 'CLASSIC') {
      activeClassicReserved = qty;
    } else if (row.reservedPool === 'PREORDER') {
      activePreorderReserved = qty;
    }
  }
  return { activeClassicReserved, activePreorderReserved };
}

async function loadAdjustmentsHistory(
  runner: DbOrTx,
  productId: string,
): Promise<StockAdjustmentHistoryItem[]> {
  const rows = await runner
    .select({
      id: stockAdjustments.id,
      productId: stockAdjustments.productId,
      adminUserId: stockAdjustments.adminUserId,
      adminName: users.name,
      adminEmail: users.email,
      saleMode: stockAdjustments.saleMode,
      delta: stockAdjustments.delta,
      reason: stockAdjustments.reason,
      batchLabel: stockAdjustments.batchLabel,
      createdAt: stockAdjustments.createdAt,
    })
    .from(stockAdjustments)
    .leftJoin(users, eq(stockAdjustments.adminUserId, users.id))
    .where(eq(stockAdjustments.productId, productId))
    .orderBy(desc(stockAdjustments.createdAt), desc(stockAdjustments.id))
    .limit(50);

  return rows.map((row) => ({
    id: row.id,
    productId: row.productId,
    adminUserId: row.adminUserId,
    adminName: row.adminName,
    adminEmail: row.adminEmail,
    saleMode: row.saleMode,
    delta: row.delta,
    reason: row.reason,
    batchLabel: row.batchLabel,
    createdAt: row.createdAt,
  }));
}

function buildInventoryContext(
  product: ProductRow,
  pendingPreorderOwed: number,
  activeClassicReserved: number,
  activePreorderReserved: number,
  adjustments: StockAdjustmentHistoryItem[],
): AdminProductInventoryContext {
  const activeReservedForCurrentMode =
    product.saleMode === 'CLASSIC' ? activeClassicReserved : activePreorderReserved;

  const availability = computeProductAvailability({
    saleMode: product.saleMode,
    stockQuantity: product.stockQuantity,
    preorderQuota: product.preorderQuota,
    preorderSoldCount: product.preorderSoldCount,
    preorderShipWindow: product.preorderShipWindow,
    activeReservedQuantity: activeReservedForCurrentMode,
  });

  const minClassicStock = activeClassicReserved;
  const minPreorderQuota =
    Math.max(product.preorderSoldCount, pendingPreorderOwed) + activePreorderReserved;

  return {
    productId: product.id,
    slug: product.slug,
    sku: product.sku,
    title: product.title,
    saleMode: product.saleMode,
    stockQuantity: product.stockQuantity,
    preorderQuota: product.preorderQuota,
    preorderSoldCount: product.preorderSoldCount,
    preorderShipWindow: product.preorderShipWindow,
    lowStockThreshold: product.lowStockThreshold,
    pendingPreorderOwed,
    activeClassicReserved,
    activePreorderReserved,
    availability,
    minClassicStock,
    minPreorderQuota,
    adjustments,
  };
}

/**
 * PostgreSQL inventory repository querying active `stock_reservations` joined to
 * `products`, `PREORDER_PAID` owed quantities, `stock_adjustments` history,
 * and transactional `FOR UPDATE` stock mutations (AD-3).
 */
export function createPgInventoryRepository(): InventoryRepository {
  return {
    async findActiveReservedByProductIds(
      productIds: readonly string[],
      now = new Date(),
    ): Promise<Record<string, number>> {
      const db = getDb();
      const validIds = Array.from(new Set(productIds)).filter((id) =>
        UUID_REGEX.test(id),
      );
      if (!db || validIds.length === 0) {
        return {};
      }

      const rows = await db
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

      const reservedMap: Record<string, number> = {};
      for (const row of rows) {
        reservedMap[row.productId] = Number(row.reservedTotal) || 0;
      }
      return reservedMap;
    },

    async findPendingPreorderOwedByProductIds(
      productIds: readonly string[],
    ): Promise<Record<string, number>> {
      const db = getDb();
      if (!db) {
        return {};
      }
      return loadPendingPreorderOwedMap(db, productIds);
    },

    async getAdminProductInventoryContext(
      productId: string,
      now = new Date(),
    ): Promise<AdminProductInventoryContext | null> {
      const db = getDb();
      if (!db || !UUID_REGEX.test(productId)) {
        return null;
      }

      const [product] = await db
        .select()
        .from(products)
        .where(and(eq(products.id, productId), isNull(products.deletedAt)))
        .limit(1);

      if (!product) {
        return null;
      }

      const [owedMap, reservedByPool, adjustments] = await Promise.all([
        loadPendingPreorderOwedMap(db, [product.id]),
        loadActiveReservationsByPool(db, product.id, now),
        loadAdjustmentsHistory(db, product.id),
      ]);

      return buildInventoryContext(
        product,
        owedMap[product.id] ?? 0,
        reservedByPool.activeClassicReserved,
        reservedByPool.activePreorderReserved,
        adjustments,
      );
    },

    async applyAdminStockOperation(
      adminUserId: string,
      input: AdminStockOperationInput,
      now = new Date(),
    ): Promise<AdminStockOperationPersistenceResult> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }

      const safeAdminUserId = UUID_REGEX.test(adminUserId) ? adminUserId : null;

      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(products)
          .where(and(eq(products.id, input.productId), isNull(products.deletedAt)))
          .limit(1)
          .for('update');

        if (!existing) {
          throw new InventoryGuardrailError(
            'NOT_FOUND',
            'PRODUCT_NOT_FOUND',
            'Produit introuvable.',
          );
        }

        const [owedMap, reservedByPool] = await Promise.all([
          loadPendingPreorderOwedMap(tx, [existing.id]),
          loadActiveReservationsByPool(tx, existing.id, now),
        ]);

        const pendingPreorderOwed = owedMap[existing.id] ?? 0;
        const { activeClassicReserved, activePreorderReserved } = reservedByPool;

        const prevAvailability = computeProductAvailability({
          saleMode: existing.saleMode,
          stockQuantity: existing.stockQuantity,
          preorderQuota: existing.preorderQuota,
          preorderSoldCount: existing.preorderSoldCount,
          preorderShipWindow: existing.preorderShipWindow,
          activeReservedQuantity:
            existing.saleMode === 'CLASSIC' ? activeClassicReserved : activePreorderReserved,
        });

        let updatedRow: ProductRow | undefined;

        switch (input.operation) {
          case 'ADJUST_STOCK': {
            if (existing.saleMode !== 'CLASSIC') {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'INVALID_MODE',
                'Ce produit est en mode Précommande. Utilisez la configuration précommande ou la bascule en vente classique.',
              );
            }

            const nextStock = existing.stockQuantity + input.delta;
            if (nextStock > 1_000_000) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'NEGATIVE_STOCK',
                'Le stock physique ne peut pas dépasser 1 000 000 unités.',
                { field: 'delta' },
              );
            }
            if (nextStock < activeClassicReserved) {
              const reason =
                activeClassicReserved > 0 ? 'BELOW_ACTIVE_RESERVATIONS' : 'NEGATIVE_STOCK';
              const msg =
                activeClassicReserved > 0
                  ? `Stock insuffisant : plancher minimum de ${activeClassicReserved} unité(s) pour préserver les réservations actives en paiement.`
                  : 'Le stock physique ne peut pas être inférieur à 0 (plancher : 0).';
              throw new InventoryGuardrailError('CONFLICT', reason, msg, {
                floor: activeClassicReserved,
                field: 'delta',
              });
            }

            const nextAvailability = computeProductAvailability({
              saleMode: 'CLASSIC',
              stockQuantity: nextStock,
              preorderQuota: existing.preorderQuota,
              preorderSoldCount: existing.preorderSoldCount,
              preorderShipWindow: existing.preorderShipWindow,
              activeReservedQuantity: activeClassicReserved,
            });

            if (
              prevAvailability.availableForSale > 0 &&
              nextAvailability.availableForSale === 0 &&
              !input.confirmZeroAvailable
            ) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'CONFIRM_ZERO_REQUIRED',
                `Cette opération ramène le disponible à 0 (${nextAvailability.label}). Confirmation requise.`,
                { field: 'confirmZeroAvailable' },
              );
            }

            const [updated] = await tx
              .update(products)
              .set({
                stockQuantity: nextStock,
                updatedAt: now,
              })
              .where(eq(products.id, existing.id))
              .returning();
            updatedRow = updated;

            await tx.insert(stockAdjustments).values({
              productId: existing.id,
              adminUserId: safeAdminUserId,
              saleMode: 'CLASSIC',
              delta: input.delta,
              reason: input.reason,
              batchLabel: input.batchLabel,
              createdAt: now,
            });
            break;
          }

          case 'UPDATE_PREORDER': {
            if (existing.saleMode !== 'PREORDER') {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'INVALID_MODE',
                'Ce produit est en mode Classique. Utilisez « Passer en précommande » pour activer la précommande.',
              );
            }

            const committedPreorder = Math.max(existing.preorderSoldCount, pendingPreorderOwed);
            const minPreorderQuota = committedPreorder + activePreorderReserved;
            if (input.preorderQuota < minPreorderQuota) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'BELOW_PREORDER_FLOOR',
                `Le quota précommande ne peut pas être inférieur au plancher de ${minPreorderQuota} unité(s) (${committedPreorder} due(s)/vendue(s) + ${activePreorderReserved} réservation(s) active(s)).`,
                { floor: minPreorderQuota, field: 'preorderQuota' },
              );
            }

            const nextAvailability = computeProductAvailability({
              saleMode: 'PREORDER',
              stockQuantity: existing.stockQuantity,
              preorderQuota: input.preorderQuota,
              preorderSoldCount: existing.preorderSoldCount,
              preorderShipWindow: input.preorderShipWindow,
              activeReservedQuantity: activePreorderReserved,
            });

            if (
              prevAvailability.availableForSale > 0 &&
              nextAvailability.availableForSale === 0 &&
              !input.confirmZeroAvailable
            ) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'CONFIRM_ZERO_REQUIRED',
                `Ce quota ramène le disponible précommande à 0 (${nextAvailability.label}). Confirmation requise.`,
                { field: 'confirmZeroAvailable' },
              );
            }

            const delta = input.preorderQuota - existing.preorderQuota;
            const [updated] = await tx
              .update(products)
              .set({
                preorderQuota: input.preorderQuota,
                preorderShipWindow: input.preorderShipWindow,
                updatedAt: now,
              })
              .where(eq(products.id, existing.id))
              .returning();
            updatedRow = updated;

            await tx.insert(stockAdjustments).values({
              productId: existing.id,
              adminUserId: safeAdminUserId,
              saleMode: 'PREORDER',
              delta,
              reason: 'PREORDER_CONFIG',
              batchLabel: input.batchLabel,
              createdAt: now,
            });
            break;
          }

          case 'SWITCH_TO_CLASSIC': {
            if (existing.saleMode !== 'PREORDER') {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'INVALID_MODE',
                'Ce produit est déjà en vente classique.',
              );
            }

            if (input.receivedUnits !== null) {
              const maxFreeSurplus = computeFreeSurplusFromArrival(
                input.receivedUnits,
                pendingPreorderOwed,
              );
              if (input.freeSurplusStock > maxFreeSurplus) {
                throw new InventoryGuardrailError(
                  'CONFLICT',
                  'BELOW_PREORDER_FLOOR',
                  `Le surplus libre (${input.freeSurplusStock}) dépasse le maximum disponible (${maxFreeSurplus}) pour ${input.receivedUnits} reçue(s) et ${pendingPreorderOwed} due(s) PREORDER_PAID.`,
                  { floor: maxFreeSurplus, field: 'freeSurplusStock' },
                );
              }
            }

            if (input.freeSurplusStock < activeClassicReserved) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'BELOW_ACTIVE_RESERVATIONS',
                `Le surplus libre ne peut pas être inférieur au plancher de ${activeClassicReserved} réservation(s) classique(s) active(s).`,
                { floor: activeClassicReserved, field: 'freeSurplusStock' },
              );
            }

            const nextAvailability = computeProductAvailability({
              saleMode: 'CLASSIC',
              stockQuantity: input.freeSurplusStock,
              preorderQuota: existing.preorderQuota,
              preorderSoldCount: existing.preorderSoldCount,
              preorderShipWindow: existing.preorderShipWindow,
              activeReservedQuantity: activeClassicReserved,
            });

            if (
              prevAvailability.availableForSale > 0 &&
              nextAvailability.availableForSale === 0 &&
              !input.confirmZeroAvailable
            ) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'CONFIRM_ZERO_REQUIRED',
                `La bascule avec un surplus libre de 0 fait passer le produit à 0 disponible (${nextAvailability.label}). Confirmation requise.`,
                { field: 'confirmZeroAvailable' },
              );
            }

            const delta = input.freeSurplusStock - existing.stockQuantity;
            const [updated] = await tx
              .update(products)
              .set({
                saleMode: 'CLASSIC',
                stockQuantity: input.freeSurplusStock,
                updatedAt: now,
              })
              .where(eq(products.id, existing.id))
              .returning();
            updatedRow = updated;

            await tx.insert(stockAdjustments).values({
              productId: existing.id,
              adminUserId: safeAdminUserId,
              saleMode: 'CLASSIC',
              delta,
              reason: 'SWITCH_TO_CLASSIC',
              batchLabel: input.batchLabel,
              createdAt: now,
            });
            break;
          }

          case 'SWITCH_TO_PREORDER': {
            if (existing.saleMode !== 'CLASSIC') {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'INVALID_MODE',
                'Ce produit est déjà en mode Précommande.',
              );
            }

            const committedPreorder = Math.max(existing.preorderSoldCount, pendingPreorderOwed);
            const minPreorderQuota = committedPreorder + activePreorderReserved;
            if (input.preorderQuota < minPreorderQuota) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'BELOW_PREORDER_FLOOR',
                `Le quota précommande ne peut pas être inférieur au plancher de ${minPreorderQuota} unité(s) (${committedPreorder} due(s)/vendue(s) + ${activePreorderReserved} réservation(s) active(s)).`,
                { floor: minPreorderQuota, field: 'preorderQuota' },
              );
            }

            const nextAvailability = computeProductAvailability({
              saleMode: 'PREORDER',
              stockQuantity: existing.stockQuantity,
              preorderQuota: input.preorderQuota,
              preorderSoldCount: existing.preorderSoldCount,
              preorderShipWindow: input.preorderShipWindow,
              activeReservedQuantity: activePreorderReserved,
            });

            if (
              prevAvailability.availableForSale > 0 &&
              nextAvailability.availableForSale === 0 &&
              !input.confirmZeroAvailable
            ) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'CONFIRM_ZERO_REQUIRED',
                `Le passage en précommande avec 0 disponible (${nextAvailability.label}) requiert une confirmation.`,
                { field: 'confirmZeroAvailable' },
              );
            }

            const delta = input.preorderQuota - existing.preorderQuota;
            const [updated] = await tx
              .update(products)
              .set({
                saleMode: 'PREORDER',
                preorderQuota: input.preorderQuota,
                preorderShipWindow: input.preorderShipWindow,
                updatedAt: now,
              })
              .where(eq(products.id, existing.id))
              .returning();
            updatedRow = updated;

            await tx.insert(stockAdjustments).values({
              productId: existing.id,
              adminUserId: safeAdminUserId,
              saleMode: 'PREORDER',
              delta,
              reason: 'SWITCH_TO_PREORDER',
              batchLabel: input.batchLabel,
              createdAt: now,
            });
            break;
          }
        }

        if (!updatedRow) {
          throw new Error('Failed to update product inventory');
        }

        const [categoryRows, adjustments] = await Promise.all([
          tx
            .select({ slug: categories.slug })
            .from(productCategories)
            .innerJoin(categories, eq(productCategories.categoryId, categories.id))
            .where(eq(productCategories.productId, updatedRow.id)),
          loadAdjustmentsHistory(tx, updatedRow.id),
        ]);

        const context = buildInventoryContext(
          updatedRow,
          pendingPreorderOwed,
          activeClassicReserved,
          activePreorderReserved,
          adjustments,
        );

        return {
          slug: updatedRow.slug,
          categorySlugs: categoryRows.map((c) => c.slug),
          context,
        };
      });
    },
  };
}

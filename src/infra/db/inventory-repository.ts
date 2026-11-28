import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { products, stockReservations } from '@/db/schema';
import type { InventoryRepository } from '@/modules/inventory';
import { getDb } from './index';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * PostgreSQL inventory repository querying active `stock_reservations` joined to
 * `products` so only reservations matching `products.sale_mode` and `expires_at > now`
 * reduce `disponible_vente` (AD-3).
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
  };
}

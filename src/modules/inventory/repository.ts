/**
 * Persistence boundary for active stock reservations (`stock_reservations` in Epic 2).
 */
export interface InventoryRepository {
  findActiveReservedByProductIds(
    productIds: readonly string[],
    now?: Date,
  ): Promise<Record<string, number>>;
}

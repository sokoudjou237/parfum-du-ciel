import type { InventoryRepository } from '@/modules/inventory';

/**
 * PostgreSQL inventory repository seam.
 * Active reservation lookup (`stock_reservations`) is introduced in Epic 2;
 * returns an empty map (0 reserved) until that table exists.
 */
export function createPgInventoryRepository(): InventoryRepository {
  return {
    async findActiveReservedByProductIds(): Promise<Record<string, number>> {
      return {};
    },
  };
}

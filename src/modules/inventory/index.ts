import type { InventoryRepository } from './repository';
import {
  computeProductAvailability,
  productAvailabilityInputSchema,
  productAvailabilityStatusSchema,
  productSaleModeSchema,
  type ProductAvailabilityInput,
  type ProductAvailabilityResult,
  type ProductAvailabilityStatus,
  type ProductSaleMode,
} from './schema';

export {
  computeProductAvailability,
  productAvailabilityInputSchema,
  productAvailabilityStatusSchema,
  productSaleModeSchema,
};

export type {
  InventoryRepository,
  ProductAvailabilityInput,
  ProductAvailabilityResult,
  ProductAvailabilityStatus,
  ProductSaleMode,
};

export interface InventoryProductSnapshot {
  id: string;
  saleMode: ProductSaleMode;
  stockQuantity: number;
  preorderQuota: number;
  preorderSoldCount: number;
  preorderShipWindow: string | null;
}

export interface InventoryModule {
  getAvailabilityForProducts(
    products: readonly InventoryProductSnapshot[],
    now?: Date,
  ): Promise<Record<string, ProductAvailabilityResult>>;
  getAvailabilityForProduct(
    product: InventoryProductSnapshot,
    now?: Date,
  ): Promise<ProductAvailabilityResult>;
}

/**
 * Inventory domain module adhering to AD-1 (zero direct infra imports).
 */
export function createInventoryModule(deps: {
  repository: InventoryRepository;
}): InventoryModule {
  return {
    async getAvailabilityForProducts(
      products: readonly InventoryProductSnapshot[],
      now = new Date(),
    ): Promise<Record<string, ProductAvailabilityResult>> {
      if (products.length === 0) {
        return {};
      }

      const ids = products.map((product) => product.id);
      let reservedByProductId: Record<string, number> = {};
      try {
        reservedByProductId = await deps.repository.findActiveReservedByProductIds(ids, now);
      } catch {
        console.warn('[inventory] failed to query active reservations, defaulting to 0');
        reservedByProductId = {};
      }

      const result: Record<string, ProductAvailabilityResult> = {};
      for (const product of products) {
        const rawReserved = reservedByProductId[product.id];
        const activeReservedQuantity =
          typeof rawReserved === 'number' && Number.isFinite(rawReserved)
            ? Math.max(0, Math.trunc(rawReserved))
            : 0;
        result[product.id] = computeProductAvailability({
          saleMode: product.saleMode,
          stockQuantity: product.stockQuantity,
          preorderQuota: product.preorderQuota,
          preorderSoldCount: product.preorderSoldCount,
          preorderShipWindow: product.preorderShipWindow,
          activeReservedQuantity,
        });
      }
      return result;
    },

    async getAvailabilityForProduct(
      product: InventoryProductSnapshot,
      now = new Date(),
    ): Promise<ProductAvailabilityResult> {
      const map = await this.getAvailabilityForProducts([product], now);
      return (
        map[product.id] ??
        computeProductAvailability({
          saleMode: product.saleMode,
          stockQuantity: product.stockQuantity,
          preorderQuota: product.preorderQuota,
          preorderSoldCount: product.preorderSoldCount,
          preorderShipWindow: product.preorderShipWindow,
          activeReservedQuantity: 0,
        })
      );
    },
  };
}

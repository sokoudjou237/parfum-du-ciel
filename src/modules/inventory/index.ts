import { actionError, actionOk, type ActionResult } from '@/lib/action-result';
import {
  InventoryGuardrailError,
  type AdminStockOperationPersistenceResult,
  type InventoryGuardrailReason,
  type InventoryRepository,
} from './repository';
import {
  STOCK_ADJUSTMENT_REASONS,
  STOCK_ADJUSTMENT_REASON_LABELS,
  adjustStockOperationSchema,
  adminStockOperationSchema,
  computeFreeSurplusFromArrival,
  computeProductAvailability,
  productAvailabilityInputSchema,
  productAvailabilityStatusSchema,
  productSaleModeSchema,
  stockAdjustmentReasonSchema,
  switchToClassicOperationSchema,
  switchToPreorderOperationSchema,
  updatePreorderOperationSchema,
  type AdjustStockOperationInput,
  type AdminProductInventoryContext,
  type AdminStockOperationInput,
  type ProductAvailabilityInput,
  type ProductAvailabilityResult,
  type ProductAvailabilityStatus,
  type ProductSaleMode,
  type StockAdjustmentHistoryItem,
  type StockAdjustmentReason,
  type SwitchToClassicOperationInput,
  type SwitchToPreorderOperationInput,
  type UpdatePreorderOperationInput,
} from './schema';

export {
  InventoryGuardrailError,
  STOCK_ADJUSTMENT_REASONS,
  STOCK_ADJUSTMENT_REASON_LABELS,
  adjustStockOperationSchema,
  adminStockOperationSchema,
  computeFreeSurplusFromArrival,
  computeProductAvailability,
  productAvailabilityInputSchema,
  productAvailabilityStatusSchema,
  productSaleModeSchema,
  stockAdjustmentReasonSchema,
  switchToClassicOperationSchema,
  switchToPreorderOperationSchema,
  updatePreorderOperationSchema,
};

export type {
  AdjustStockOperationInput,
  AdminProductInventoryContext,
  AdminStockOperationInput,
  AdminStockOperationPersistenceResult,
  InventoryGuardrailReason,
  InventoryRepository,
  ProductAvailabilityInput,
  ProductAvailabilityResult,
  ProductAvailabilityStatus,
  ProductSaleMode,
  StockAdjustmentHistoryItem,
  StockAdjustmentReason,
  SwitchToClassicOperationInput,
  SwitchToPreorderOperationInput,
  UpdatePreorderOperationInput,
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
  getPendingPreorderOwedByProductIds(
    productIds: readonly string[],
  ): Promise<Record<string, number>>;
  getAdminProductInventoryContext(
    productId: string,
    now?: Date,
  ): Promise<ActionResult<AdminProductInventoryContext>>;
  applyAdminStockOperation(
    adminUserId: string,
    rawInput: unknown,
    now?: Date,
  ): Promise<ActionResult<AdminStockOperationPersistenceResult>>;
}

function zodIssuesToActionError<T>(
  issues: readonly { path: PropertyKey[]; message: string }[],
): ActionResult<T> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map((part) => String(part)).join('.');
    if (key && !fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  const first = issues[0];
  const firstField = first?.path.map((part) => String(part)).join('.');
  return actionError('VALIDATION_ERROR', first?.message ?? 'Données invalides.', {
    ...(firstField ? { field: firstField } : {}),
    ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
  });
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

    async getPendingPreorderOwedByProductIds(
      productIds: readonly string[],
    ): Promise<Record<string, number>> {
      if (productIds.length === 0 || !deps.repository.findPendingPreorderOwedByProductIds) {
        return {};
      }
      try {
        return await deps.repository.findPendingPreorderOwedByProductIds(productIds);
      } catch {
        console.warn('[inventory] failed to query pending PREORDER_PAID units, defaulting to 0');
        return {};
      }
    },

    async getAdminProductInventoryContext(
      productId: string,
      now = new Date(),
    ): Promise<ActionResult<AdminProductInventoryContext>> {
      if (!deps.repository.getAdminProductInventoryContext) {
        return actionError('INTERNAL_ERROR', 'Service stock indisponible.');
      }
      try {
        const context = await deps.repository.getAdminProductInventoryContext(productId, now);
        if (!context) {
          return actionError('NOT_FOUND', 'Produit introuvable.');
        }
        return actionOk(context);
      } catch {
        console.error('[inventory] getAdminProductInventoryContext failed');
        return actionError('INTERNAL_ERROR', 'Impossible de charger les données de stock.');
      }
    },

    async applyAdminStockOperation(
      adminUserId: string,
      rawInput: unknown,
      now = new Date(),
    ): Promise<ActionResult<AdminStockOperationPersistenceResult>> {
      if (!adminUserId || adminUserId.trim().length === 0) {
        return actionError('UNAUTHORIZED', 'Authentification administrateur requise.');
      }

      const parsed = adminStockOperationSchema.safeParse(rawInput);
      if (!parsed.success) {
        return zodIssuesToActionError(parsed.error.issues);
      }

      if (!deps.repository.applyAdminStockOperation) {
        return actionError('INTERNAL_ERROR', 'Service stock indisponible.');
      }

      try {
        const result = await deps.repository.applyAdminStockOperation(
          adminUserId,
          parsed.data,
          now,
        );
        return actionOk(result);
      } catch (error) {
        if (error instanceof InventoryGuardrailError) {
          return actionError(error.code, error.message, {
            ...(error.field ? { field: error.field } : {}),
          });
        }
        console.error('[inventory] applyAdminStockOperation failed');
        return actionError('INTERNAL_ERROR', 'Impossible d’enregistrer le mouvement de stock.');
      }
    },
  };
}

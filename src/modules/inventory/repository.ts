import type { AdminProductInventoryContext, AdminStockOperationInput } from './schema';

export type InventoryGuardrailReason =
  | 'PRODUCT_NOT_FOUND'
  | 'INVALID_MODE'
  | 'BELOW_ACTIVE_RESERVATIONS'
  | 'BELOW_PREORDER_FLOOR'
  | 'NEGATIVE_STOCK'
  | 'CONFIRM_ZERO_REQUIRED';

export class InventoryGuardrailError extends Error {
  readonly code: 'NOT_FOUND' | 'CONFLICT';
  readonly reason: InventoryGuardrailReason;
  readonly floor?: number;
  readonly field?: string;

  constructor(
    code: 'NOT_FOUND' | 'CONFLICT',
    reason: InventoryGuardrailReason,
    message: string,
    options?: { floor?: number; field?: string },
  ) {
    super(message);
    this.name = 'InventoryGuardrailError';
    this.code = code;
    this.reason = reason;
    this.floor = options?.floor;
    this.field = options?.field;
  }
}

export interface AdminStockOperationPersistenceResult {
  slug: string;
  categorySlugs: string[];
  context: AdminProductInventoryContext;
}

/**
 * Persistence boundary for active stock reservations, PREORDER_PAID obligations,
 * and transactional admin inventory operations (`FOR UPDATE`).
 */
export interface InventoryRepository {
  findActiveReservedByProductIds(
    productIds: readonly string[],
    now?: Date,
  ): Promise<Record<string, number>>;
  findPendingPreorderOwedByProductIds?(
    productIds: readonly string[],
  ): Promise<Record<string, number>>;
  getAdminProductInventoryContext?(
    productId: string,
    now?: Date,
  ): Promise<AdminProductInventoryContext | null>;
  applyAdminStockOperation?(
    adminUserId: string,
    input: AdminStockOperationInput,
    now?: Date,
  ): Promise<AdminStockOperationPersistenceResult>;
}

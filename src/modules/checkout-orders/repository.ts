import type {
  CheckoutCustomerSnapshot,
  CheckoutIntentItemSnapshot,
  CheckoutPricingSnapshot,
  CheckoutShippingSnapshot,
  OrderType,
  ProductSaleMode,
  ShippingCarrierMethod,
  ShippingZoneCode,
  StoreSettingsRow,
} from '@/db/schema';
import type {
  CartProductRecord,
  PromotionWithTargetsRecord,
  ShippingZoneWithRatesRecord,
} from '@/modules/pricing-shipping';
import type { ReleaseCheckoutDraftResult } from './schema';

export interface PromotionUsageCounts {
  activeReservedCount: number;
  confirmedCount: number;
  customerUsedCount: number;
}

export interface InsertCheckoutIntentRecord {
  checkoutSessionTokenHash: string;
  recoveryTokenHash: string;
  userId: string | null;
  guestEmail: string;
  customerKeyHash: string;
  orderType: OrderType;
  consolidatedShipWindow: string | null;
  cgvAcceptedAt: Date;
  shippingZoneCode: ShippingZoneCode;
  shippingCarrierMethod: ShippingCarrierMethod;
  shippingRateId: string | null;
  promoCode: string | null;
  promotionId: string | null;
  subtotalCents: number;
  autoDiscountCents: number;
  promoDiscountCents: number;
  totalDiscountCents: number;
  shippingCents: number;
  customsSurchargeCents: number;
  shippingTotalCents: number;
  totalTtcCents: number;
  totalHtCents: number;
  vatCents: number;
  vatEnabled: boolean;
  vatRateBps: number;
  vatMention: string;
  currency: 'eur';
  itemsSnapshotJson: CheckoutIntentItemSnapshot[];
  customerSnapshotJson: CheckoutCustomerSnapshot;
  shippingSnapshotJson: CheckoutShippingSnapshot;
  pricingSnapshotJson: CheckoutPricingSnapshot;
  expiresAt: Date;
  now: Date;
}

export interface InsertStockReservationRecord {
  checkoutIntentId: string;
  productId: string;
  checkoutSessionTokenHash: string;
  reservedPool: ProductSaleMode;
  quantity: number;
  expiresAt: Date;
  now: Date;
}

export interface InsertPromotionRedemptionRecord {
  promotionId: string;
  checkoutIntentId: string;
  checkoutSessionTokenHash: string;
  customerKeyHash: string;
  discountCents: number;
  expiresAt: Date;
  now: Date;
}

/**
 * Transactional persistence operations executed under sorted `FOR UPDATE` row locks.
 */
export interface CheckoutReservationTransactionContext {
  lockSession(sessionTokenHash: string): Promise<void>;
  lockProductsForUpdate(productIds: readonly string[]): Promise<CartProductRecord[]>;
  lockPromotionsForUpdate(
    normalizedPromoCode: string | null,
  ): Promise<PromotionWithTargetsRecord[]>;
  releaseSessionReservations(
    sessionTokenHash: string,
    now: Date,
  ): Promise<ReleaseCheckoutDraftResult>;
  countActiveReservedByProductIds(
    productIds: readonly string[],
    now: Date,
  ): Promise<Record<string, number>>;
  getPromotionUsageCounts(
    promotionIds: readonly string[],
    customerKeyHash: string,
    now: Date,
  ): Promise<Record<string, PromotionUsageCounts>>;
  findActiveShippingZonesWithRates(): Promise<ShippingZoneWithRatesRecord[]>;
  findStoreSettings(): Promise<StoreSettingsRow | null>;
  insertCheckoutIntent(input: InsertCheckoutIntentRecord): Promise<{ id: string }>;
  insertStockReservations(
    records: readonly InsertStockReservationRecord[],
  ): Promise<void>;
  insertPromotionRedemptions(
    records: readonly InsertPromotionRedemptionRecord[],
  ): Promise<void>;
}

export interface CheckoutRepository {
  withTransaction<T>(
    fn: (tx: CheckoutReservationTransactionContext) => Promise<T>,
  ): Promise<T>;
  releaseDraftBySessionTokenHash(
    sessionTokenHash: string,
    now: Date,
  ): Promise<ReleaseCheckoutDraftResult>;
}

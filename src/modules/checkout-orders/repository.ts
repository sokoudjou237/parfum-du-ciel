import type {
  CheckoutCustomerSnapshot,
  CheckoutIntentItemSnapshot,
  CheckoutIntentStatus,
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
import type { AccountOrderRecord, TrackingLookupKey, TrackingOrderRecord } from './tracking';

export interface PromotionUsageCounts {
  activeReservedCount: number;
  confirmedCount: number;
  customerUsedCount: number;
}

export interface InsertCheckoutIntentRecord {
  /** Application-generated id so the recovery token can be derived before insertion. */
  id: string;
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

export interface CheckoutIntentStatusRecord {
  id: string;
  status: CheckoutIntentStatus;
  paymentIntentId: string | null;
  orderType: OrderType;
  consolidatedShipWindow: string | null;
  totalTtcCents: number;
  currency: 'eur';
  expiresAt: Date;
  confirmedAt: Date | null;
  releasedAt: Date | null;
}

export interface RecoveryIntentRecord {
  status: CheckoutIntentStatus;
  itemsSnapshot: CheckoutIntentItemSnapshot[];
  customerSnapshot: CheckoutCustomerSnapshot;
  promoCode: string | null;
}

export interface OrderEmailRecord {
  orderId: string;
  orderNumber: string;
  guestEmail: string;
  firstName: string;
  orderType: OrderType;
  consolidatedShipWindow: string | null;
  shippingZoneCode: ShippingZoneCode;
  shippingLabel: string;
  totalDiscountCents: number;
  shippingTotalCents: number;
  totalTtcCents: number;
  vatEnabled: boolean;
  vatCents: number;
  vatMention: string;
  receiptUrl: string | null;
  lines: Array<{
    title: string;
    quantity: number;
    lineTotalCents: number;
    reservedPool: ProductSaleMode;
    shipWindow: string | null;
  }>;
}

export interface IntentEmailRecord {
  checkoutIntentId: string;
  guestEmail: string;
  firstName: string;
  totalTtcCents: number;
  paymentIntentId: string | null;
}

export interface CheckoutRepository {
  withTransaction<T>(
    fn: (tx: CheckoutReservationTransactionContext) => Promise<T>,
  ): Promise<T>;
  releaseDraftBySessionTokenHash(
    sessionTokenHash: string,
    now: Date,
  ): Promise<ReleaseCheckoutDraftResult>;
  attachPaymentIntent?(params: {
    checkoutIntentId: string;
    paymentIntentId: string;
    now: Date;
  }): Promise<boolean>;
  releaseCheckoutIntentById?(params: {
    checkoutIntentId: string;
    now: Date;
  }): Promise<boolean>;
  processPaymentWebhook?(
    input: ProcessPaymentWebhookInput,
  ): Promise<ProcessPaymentWebhookResult>;
  setOrderReceiptUrl?(params: { orderId: string; receiptUrl: string }): Promise<boolean>;
  resolvePaymentIncident?(input: ResolvePaymentIncidentInput): Promise<void>;
  runWithCronLock?<T>(fn: () => Promise<T>): Promise<{ acquired: boolean; value?: T }>;
  expireDueCheckoutIntents?(params: {
    now: Date;
    limit: number;
  }): Promise<ExpiredCheckoutIntentRecord[]>;
  purgeEphemeralData?(params: {
    now: Date;
    intentsCreatedBefore: Date;
  }): Promise<{ purgedRateLimits: number; purgedIntents: number }>;
  listOpenRefundIncidents?(params: {
    createdBefore: Date;
    limit: number;
  }): Promise<OpenRefundIncidentRecord[]>;
  findOrderForTracking?(key: TrackingLookupKey): Promise<TrackingOrderRecord | null>;
  /** Orders of one account, strictly `WHERE orders.user_id = userId` (never by email). */
  listOrdersForUser?(userId: string): Promise<AccountOrderRecord[]>;
  findOrderEmailData?(orderId: string): Promise<OrderEmailRecord | null>;
  findIntentEmailData?(checkoutIntentId: string): Promise<IntentEmailRecord | null>;
  findRecoveryIntentByTokenHash?(
    recoveryTokenHash: string,
  ): Promise<RecoveryIntentRecord | null>;
  findLatestCheckoutIntentBySession?(params: {
    sessionTokenHash: string;
    checkoutIntentId?: string | null;
  }): Promise<CheckoutIntentStatusRecord | null>;
  findAdminDashboardSummary?(now: Date): Promise<AdminDashboardRawData>;
}

export type PaymentWebhookAction = 'CONFIRM' | 'RELEASE';

export interface ProcessPaymentWebhookInput {
  provider: string;
  eventId: string;
  eventType: string;
  paymentIntentId: string;
  action: PaymentWebhookAction;
  amountReceived: number | null;
  currency: string | null;
  now: Date;
  generateOrderNumber: (now: Date) => string;
  /** Derives the persisted tracking token hash from the generated order number. */
  computeTrackingTokenHash: (orderNumber: string) => string;
}

export type PaymentWebhookOutcome =
  | 'DUPLICATE'
  | 'ORDER_CREATED'
  | 'RELEASED'
  | 'RECOVERED'
  | 'OVERSOLD_REFUNDED'
  | 'EXPIRED_REFUNDED'
  | 'IGNORED_NO_INTENT'
  | 'IGNORED_INELIGIBLE'
  | 'IGNORED_INSUFFICIENT_STOCK'
  | 'IGNORED_AMOUNT_MISMATCH';

export interface ProcessPaymentWebhookResult {
  outcome: PaymentWebhookOutcome;
  checkoutIntentId?: string;
  orderId?: string;
  orderNumber?: string;
  refund?: PaymentWebhookRefund;
  /** Products whose active pool crossed the low-stock threshold downwards in this confirmation. */
  lowStock?: LowStockCrossing[];
}

export interface LowStockCrossing {
  productId: string;
  title: string;
  pool: ProductSaleMode;
  remaining: number;
  threshold: number;
}

export interface PaymentWebhookRefund {
  paymentIntentId: string;
  amountCents: number;
  idempotencyKey: string;
  incidentId: string;
  checkoutIntentId?: string | null;
}

export interface ResolvePaymentIncidentInput {
  incidentId: string;
  status: 'OPEN' | 'RESOLVED';
  kind?: string;
  details?: Record<string, unknown>;
  now: Date;
}

export interface ExpiredCheckoutIntentRecord {
  id: string;
  paymentIntentId: string | null;
}

export interface OpenRefundIncidentRecord {
  incidentId: string;
  paymentIntentId: string;
  amountCents: number;
  idempotencyKey: string;
  checkoutIntentId?: string | null;
}

export interface AdminDashboardProductRaw {
  id: string;
  slug: string;
  sku: string;
  title: string;
  saleMode: ProductSaleMode;
  stockQuantity: number;
  preorderQuota: number;
  preorderSoldCount: number;
  preorderShipWindow: string | null;
  lowStockThreshold: number;
}

export interface AdminDashboardRawData {
  ordersTodayCount: number;
  ordersTodayRevenueCents: number;
  pendingPreordersCount: number;
  activeReservationIntentsCount: number;
  activeReservedByProductId: Record<string, number>;
  activeProducts: AdminDashboardProductRaw[];
}

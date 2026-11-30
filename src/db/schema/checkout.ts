import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { products } from './catalog';
import {
  checkoutIntentStatusEnum,
  orderTypeEnum,
  productSaleModeEnum,
  promotionRedemptionStatusEnum,
  shippingCarrierMethodEnum,
  shippingZoneCodeEnum,
  stockReservationStatusEnum,
  type ProductSaleMode,
  type ShippingCarrierMethod,
  type ShippingCustomsMode,
  type ShippingFormat,
  type ShippingZoneCode,
} from './enums';
import { promotions } from './promotions';

export interface CheckoutIntentItemSnapshot {
  productId: string;
  slug: string;
  sku: string;
  title: string;
  unitPriceCents: number;
  quantity: number;
  reservedPool: ProductSaleMode;
  shipWindow: string | null;
  weightGrams: number;
  shippingFormat: ShippingFormat;
  lineSubtotalCents: number;
  lineAutoDiscountCents: number;
  linePromoDiscountCents: number;
  lineTotalCents: number;
}

export interface CheckoutCustomerSnapshot {
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  addressLine1: string;
  addressLine2: string | null;
  postalCode: string;
  city: string;
  countryCode: string;
  billingSameAsShipping: boolean;
  billingFullName: string | null;
  billingAddressLine1: string | null;
  billingPostalCode: string | null;
  billingCity: string | null;
  billingCountryCode: string | null;
}

export interface CheckoutShippingSnapshot {
  zoneId: string;
  zoneCode: ShippingZoneCode;
  zoneName: string;
  rateId: string;
  carrierMethod: ShippingCarrierMethod;
  label: string;
  estimatedDaysLabel: string;
  formatApplied: ShippingFormat;
  totalWeightGrams: number;
  baseShippingCents: number;
  effectiveCarrierCents: number;
  isFreeShipping: boolean;
  customsMode: ShippingCustomsMode;
  customsSurchargeCents: number;
  customsNotice: string | null;
  shippingTotalCents: number;
  hideCarrierAddress: boolean;
  pickupDistrict: string | null;
  pickupInstructions: string | null;
  relayPointName: string | null;
}

export interface CheckoutPricingSnapshot {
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
  appliedAutoCampaigns: Array<{
    id: string;
    name: string;
    discountCents: number;
  }>;
  appliedPromo: {
    id: string;
    name: string;
    code: string;
    discountCents: number;
  } | null;
}

/**
 * Atomic checkout reservation intent storing frozen pricing, customer, shipping,
 * and item snapshots along with TTL expiration and recovery token hash (AD-3).
 * `user_id` is a nullable FK to `users` (ON DELETE SET NULL).
 */
export const checkoutIntents = pgTable(
  'checkout_intents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    checkoutSessionTokenHash: text('checkout_session_token_hash').notNull(),
    recoveryTokenHash: text('recovery_token_hash').notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestEmail: text('guest_email').notNull(),
    customerKeyHash: text('customer_key_hash').notNull(),
    status: checkoutIntentStatusEnum('status').notNull().default('INITIATED'),
    orderType: orderTypeEnum('order_type').notNull(),
    consolidatedShipWindow: text('consolidated_ship_window'),
    paymentIntentId: text('payment_intent_id'),
    cgvAcceptedAt: timestamp('cgv_accepted_at', { withTimezone: true }).notNull(),
    shippingZoneCode: shippingZoneCodeEnum('shipping_zone_code').notNull(),
    shippingCarrierMethod: shippingCarrierMethodEnum('shipping_carrier_method').notNull(),
    shippingRateId: uuid('shipping_rate_id'),
    promoCode: text('promo_code'),
    promotionId: uuid('promotion_id').references(() => promotions.id, {
      onDelete: 'set null',
    }),
    subtotalCents: integer('subtotal_cents').notNull(),
    autoDiscountCents: integer('auto_discount_cents').notNull().default(0),
    promoDiscountCents: integer('promo_discount_cents').notNull().default(0),
    totalDiscountCents: integer('total_discount_cents').notNull().default(0),
    shippingCents: integer('shipping_cents').notNull().default(0),
    customsSurchargeCents: integer('customs_surcharge_cents').notNull().default(0),
    shippingTotalCents: integer('shipping_total_cents').notNull().default(0),
    totalTtcCents: integer('total_ttc_cents').notNull(),
    totalHtCents: integer('total_ht_cents').notNull(),
    vatCents: integer('vat_cents').notNull().default(0),
    vatEnabled: boolean('vat_enabled').notNull().default(false),
    vatRateBps: integer('vat_rate_bps').notNull().default(0),
    vatMention: text('vat_mention').notNull(),
    currency: text('currency').notNull().default('eur'),
    itemsSnapshotJson: jsonb('items_snapshot_json')
      .$type<CheckoutIntentItemSnapshot[]>()
      .notNull(),
    customerSnapshotJson: jsonb('customer_snapshot_json')
      .$type<CheckoutCustomerSnapshot>()
      .notNull(),
    shippingSnapshotJson: jsonb('shipping_snapshot_json')
      .$type<CheckoutShippingSnapshot>()
      .notNull(),
    pricingSnapshotJson: jsonb('pricing_snapshot_json')
      .$type<CheckoutPricingSnapshot>()
      .notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('checkout_intents_recovery_token_uidx').on(table.recoveryTokenHash),
    uniqueIndex('checkout_intents_payment_intent_uidx')
      .on(table.paymentIntentId)
      .where(sql`${table.paymentIntentId} IS NOT NULL`),
    index('checkout_intents_session_status_idx').on(
      table.checkoutSessionTokenHash,
      table.status,
    ),
    index('checkout_intents_status_expires_idx').on(table.status, table.expiresAt),
    index('checkout_intents_customer_key_idx').on(table.customerKeyHash),
    check(
      'checkout_intents_session_hash_chk',
      sql`char_length(${table.checkoutSessionTokenHash}) > 0`,
    ),
    check(
      'checkout_intents_recovery_hash_chk',
      sql`char_length(${table.recoveryTokenHash}) > 0`,
    ),
    check('checkout_intents_currency_chk', sql`${table.currency} = 'eur'`),
    check(
      'checkout_intents_amounts_chk',
      sql`${table.subtotalCents} >= 0 AND ${table.autoDiscountCents} >= 0 AND ${table.promoDiscountCents} >= 0 AND ${table.totalDiscountCents} >= 0 AND ${table.shippingCents} >= 0 AND ${table.customsSurchargeCents} >= 0 AND ${table.shippingTotalCents} >= 0 AND ${table.totalTtcCents} >= 0 AND ${table.totalHtCents} >= 0 AND ${table.vatCents} >= 0 AND ${table.vatRateBps} >= 0`,
    ),
  ],
);

export type CheckoutIntentRow = typeof checkoutIntents.$inferSelect;
export type NewCheckoutIntentRow = typeof checkoutIntents.$inferInsert;

/**
 * Per-product stock / preorder quota reservation with frozen `reserved_pool`
 * (`CLASSIC` or `PREORDER`) so active reservations remain isolated across mode switches.
 */
export const stockReservations = pgTable(
  'stock_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    checkoutIntentId: uuid('checkout_intent_id')
      .notNull()
      .references(() => checkoutIntents.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    checkoutSessionTokenHash: text('checkout_session_token_hash').notNull(),
    reservedPool: productSaleModeEnum('reserved_pool').notNull(),
    quantity: integer('quantity').notNull(),
    status: stockReservationStatusEnum('status').notNull().default('RESERVED'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('stock_reservations_intent_product_uidx').on(
      table.checkoutIntentId,
      table.productId,
    ),
    index('stock_reservations_active_lookup_idx').on(
      table.productId,
      table.status,
      table.reservedPool,
      table.expiresAt,
    ),
    index('stock_reservations_session_status_idx').on(
      table.checkoutSessionTokenHash,
      table.status,
    ),
    index('stock_reservations_status_expires_idx').on(table.status, table.expiresAt),
    check('stock_reservations_quantity_chk', sql`${table.quantity} > 0`),
    check(
      'stock_reservations_session_hash_chk',
      sql`char_length(${table.checkoutSessionTokenHash}) > 0`,
    ),
  ],
);

export type StockReservationRow = typeof stockReservations.$inferSelect;
export type NewStockReservationRow = typeof stockReservations.$inferInsert;

/**
 * Promotion usage reservation and confirmation ledger keyed by `customer_key_hash`
 * (`u:<userId>` or `HMAC-SHA256(normalizedEmail)`).
 * `order_id` remains a nullable un-constrained UUID until Epic 2 Story 2.4 (`orders`).
 */
export const promotionRedemptions = pgTable(
  'promotion_redemptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    promotionId: uuid('promotion_id')
      .notNull()
      .references(() => promotions.id, { onDelete: 'cascade' }),
    checkoutIntentId: uuid('checkout_intent_id')
      .notNull()
      .references(() => checkoutIntents.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id'),
    checkoutSessionTokenHash: text('checkout_session_token_hash').notNull(),
    customerKeyHash: text('customer_key_hash').notNull(),
    discountCents: integer('discount_cents').notNull().default(0),
    status: promotionRedemptionStatusEnum('status').notNull().default('RESERVED'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('promotion_redemptions_intent_promo_uidx').on(
      table.checkoutIntentId,
      table.promotionId,
    ),
    index('promotion_redemptions_promo_status_expires_idx').on(
      table.promotionId,
      table.status,
      table.expiresAt,
    ),
    index('promotion_redemptions_promo_customer_status_idx').on(
      table.promotionId,
      table.customerKeyHash,
      table.status,
      table.expiresAt,
    ),
    index('promotion_redemptions_session_status_idx').on(
      table.checkoutSessionTokenHash,
      table.status,
    ),
    check('promotion_redemptions_discount_chk', sql`${table.discountCents} >= 0`),
    check(
      'promotion_redemptions_customer_key_chk',
      sql`char_length(${table.customerKeyHash}) > 0`,
    ),
  ],
);

export type PromotionRedemptionRow = typeof promotionRedemptions.$inferSelect;
export type NewPromotionRedemptionRow = typeof promotionRedemptions.$inferInsert;

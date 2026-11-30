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
  checkoutIntents,
  type CheckoutCustomerSnapshot,
  type CheckoutPricingSnapshot,
  type CheckoutShippingSnapshot,
} from './checkout';
import {
  orderStatusEnum,
  orderTypeEnum,
  productSaleModeEnum,
  shippingCarrierMethodEnum,
  shippingFormatEnum,
  shippingZoneCodeEnum,
} from './enums';

/**
 * Paid order created atomically by the Stripe webhook from the frozen
 * `checkout_intents` snapshots (no price recomputation). `user_id` is a nullable
 * FK to `users` (ON DELETE SET NULL).
 * Only the SHA-256 hash of the 256-bit tracking token is stored.
 */
export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderNumber: text('order_number').notNull(),
    checkoutIntentId: uuid('checkout_intent_id').references(() => checkoutIntents.id, {
      onDelete: 'set null',
    }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestEmail: text('guest_email').notNull(),
    status: orderStatusEnum('status').notNull(),
    orderType: orderTypeEnum('order_type').notNull(),
    consolidatedShipWindow: text('consolidated_ship_window'),
    paymentIntentId: text('payment_intent_id').notNull(),
    trackingTokenHash: text('tracking_token_hash').notNull(),
    shippingZoneCode: shippingZoneCodeEnum('shipping_zone_code').notNull(),
    shippingCarrierMethod: shippingCarrierMethodEnum('shipping_carrier_method').notNull(),
    promoCode: text('promo_code'),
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
    customerSnapshotJson: jsonb('customer_snapshot_json')
      .$type<CheckoutCustomerSnapshot>()
      .notNull(),
    shippingSnapshotJson: jsonb('shipping_snapshot_json')
      .$type<CheckoutShippingSnapshot>()
      .notNull(),
    pricingSnapshotJson: jsonb('pricing_snapshot_json')
      .$type<CheckoutPricingSnapshot>()
      .notNull(),
    receiptUrl: text('receipt_url'),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('orders_order_number_uidx').on(table.orderNumber),
    uniqueIndex('orders_checkout_intent_uidx').on(table.checkoutIntentId),
    uniqueIndex('orders_tracking_token_hash_uidx').on(table.trackingTokenHash),
    uniqueIndex('orders_payment_intent_uidx').on(table.paymentIntentId),
    index('orders_user_id_idx').on(table.userId),
    index('orders_status_created_idx').on(table.status, table.createdAt),
    check('orders_currency_chk', sql`${table.currency} = 'eur'`),
    check('orders_total_chk', sql`${table.totalTtcCents} >= 0`),
  ],
);

export type OrderRow = typeof orders.$inferSelect;
export type NewOrderRow = typeof orders.$inferInsert;

/** Order lines frozen from `checkout_intents.items_snapshot_json`. */
export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    slug: text('slug').notNull(),
    sku: text('sku').notNull(),
    title: text('title').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    quantity: integer('quantity').notNull(),
    reservedPool: productSaleModeEnum('reserved_pool').notNull(),
    shipWindow: text('ship_window'),
    weightGrams: integer('weight_grams').notNull(),
    shippingFormat: shippingFormatEnum('shipping_format').notNull(),
    lineSubtotalCents: integer('line_subtotal_cents').notNull(),
    lineAutoDiscountCents: integer('line_auto_discount_cents').notNull().default(0),
    linePromoDiscountCents: integer('line_promo_discount_cents').notNull().default(0),
    lineTotalCents: integer('line_total_cents').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('order_items_order_idx').on(table.orderId),
    index('order_items_product_idx').on(table.productId),
    check('order_items_quantity_chk', sql`${table.quantity} > 0`),
  ],
);

export type OrderItemRow = typeof orderItems.$inferSelect;
export type NewOrderItemRow = typeof orderItems.$inferInsert;

/** Provider webhook journal; `UNIQUE(provider, event_id)` guarantees idempotency. */
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    paymentIntentId: text('payment_intent_id'),
    outcome: text('outcome'),
    processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('webhook_events_provider_event_uidx').on(table.provider, table.eventId),
    index('webhook_events_payment_intent_idx').on(table.paymentIntentId),
  ],
);

export type WebhookEventRow = typeof webhookEvents.$inferSelect;

/** Payment anomalies needing manual / automated follow-up (refunds handled in Story 2.5). */
export const paymentIncidents = pgTable(
  'payment_incidents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kind: text('kind').notNull(),
    paymentIntentId: text('payment_intent_id'),
    checkoutIntentId: uuid('checkout_intent_id').references(() => checkoutIntents.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('OPEN'),
    details: jsonb('details').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [
    index('payment_incidents_status_idx').on(table.status, table.createdAt),
    index('payment_incidents_payment_intent_idx').on(table.paymentIntentId),
  ],
);

export type PaymentIncidentRow = typeof paymentIncidents.$inferSelect;

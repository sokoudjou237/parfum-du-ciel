import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  shippingCarrierMethodEnum,
  shippingCustomsModeEnum,
  shippingFormatEnum,
  shippingZoneCodeEnum,
} from './enums';

/**
 * Multi-zone shipping rules (LOCAL_TOULOUSE, FR_METRO, DROM_971_976,
 * INTL_MAURICE_MADAGASCAR, INTL_WORLD) with franco threshold and customs handling.
 */
export const shippingZones = pgTable(
  'shipping_zones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: shippingZoneCodeEnum('code').notNull().unique(),
    name: text('name').notNull(),
    description: text('description'),
    countryCodes: text('country_codes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    postalPrefixes: text('postal_prefixes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    freeShippingThresholdCents: integer('free_shipping_threshold_cents'),
    customsMode: shippingCustomsModeEnum('customs_mode').notNull().default('NONE'),
    customsSurchargeCents: integer('customs_surcharge_cents').notNull().default(0),
    customsNotice: text('customs_notice'),
    pickupDistrict: text('pickup_district'),
    pickupInstructions: text('pickup_instructions'),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('shipping_zones_active_sort_idx').on(table.isActive, table.sortOrder),
    check(
      'shipping_zones_free_threshold_chk',
      sql`${table.freeShippingThresholdCents} IS NULL OR ${table.freeShippingThresholdCents} >= 0`,
    ),
    check(
      'shipping_zones_customs_surcharge_chk',
      sql`${table.customsSurchargeCents} >= 0`,
    ),
  ],
);

export type ShippingZoneRow = typeof shippingZones.$inferSelect;
export type NewShippingZoneRow = typeof shippingZones.$inferInsert;

/**
 * Weight-bracket and shipping-format rate tiers per shipping zone and carrier method.
 * All rates are integer TTC cents (`price_cents`) and integer grams.
 */
export const shippingRates = pgTable(
  'shipping_rates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => shippingZones.id, { onDelete: 'cascade' }),
    carrierMethod: shippingCarrierMethodEnum('carrier_method').notNull(),
    label: text('label').notNull(),
    formatFilter: shippingFormatEnum('format_filter').notNull().default('STANDARD'),
    minWeightGrams: integer('min_weight_grams').notNull().default(0),
    maxWeightGrams: integer('max_weight_grams').notNull(),
    priceCents: integer('price_cents').notNull(),
    estimatedDaysLabel: text('estimated_days_label').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('shipping_rates_zone_lookup_idx').on(
      table.zoneId,
      table.isActive,
      table.formatFilter,
      table.minWeightGrams,
      table.maxWeightGrams,
    ),
    check(
      'shipping_rates_weight_range_chk',
      sql`${table.minWeightGrams} >= 0 AND ${table.maxWeightGrams} >= ${table.minWeightGrams}`,
    ),
    check('shipping_rates_price_cents_chk', sql`${table.priceCents} >= 0`),
  ],
);

export type ShippingRateRow = typeof shippingRates.$inferSelect;
export type NewShippingRateRow = typeof shippingRates.$inferInsert;

import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { categories, products } from './catalog';
import { promotionDiscountTypeEnum, promotionScopeEnum } from './enums';

/**
 * Automatic campaigns (code IS NULL) and promo codes (uppercase trimmed code).
 * Percentage discounts are stored in basis points (`_bps`, 1000 = 10%) and fixed
 * discounts in integer TTC cents (`_cents`).
 */
export const promotions = pgTable(
  'promotions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    code: text('code'),
    scope: promotionScopeEnum('scope').notNull(),
    discountType: promotionDiscountTypeEnum('discount_type').notNull(),
    discountValue: integer('discount_value').notNull(),
    minSubtotalCents: integer('min_subtotal_cents').notNull().default(0),
    maxUses: integer('max_uses'),
    maxUsesPerCustomer: integer('max_uses_per_customer'),
    usedCount: integer('used_count').notNull().default(0),
    isStackable: boolean('is_stackable').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('promotions_code_uidx')
      .on(table.code)
      .where(sql`${table.code} IS NOT NULL`),
    index('promotions_active_window_idx').on(
      table.isActive,
      table.code,
      table.startsAt,
      table.endsAt,
    ),
    check(
      'promotions_code_upper_chk',
      sql`${table.code} IS NULL OR (${table.code} = UPPER(BTRIM(${table.code})) AND BTRIM(${table.code}) <> '')`,
    ),
    check(
      'promotions_discount_value_chk',
      sql`${table.discountValue} > 0 AND (${table.discountType} <> 'PERCENT' OR ${table.discountValue} <= 10000)`,
    ),
    check('promotions_min_subtotal_chk', sql`${table.minSubtotalCents} >= 0`),
    check(
      'promotions_max_uses_chk',
      sql`${table.maxUses} IS NULL OR ${table.maxUses} > 0`,
    ),
    check(
      'promotions_max_uses_per_customer_chk',
      sql`${table.maxUsesPerCustomer} IS NULL OR ${table.maxUsesPerCustomer} > 0`,
    ),
    check('promotions_used_count_chk', sql`${table.usedCount} >= 0`),
    check(
      'promotions_dates_chk',
      sql`${table.startsAt} IS NULL OR ${table.endsAt} IS NULL OR ${table.endsAt} >= ${table.startsAt}`,
    ),
  ],
);

export type PromotionRow = typeof promotions.$inferSelect;
export type NewPromotionRow = typeof promotions.$inferInsert;

/**
 * Target products or categories for PRODUCT / CATEGORY scoped promotions.
 * Enforces XOR between product_id and category_id.
 */
export const promotionTargets = pgTable(
  'promotion_targets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    promotionId: uuid('promotion_id')
      .notNull()
      .references(() => promotions.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'cascade' }),
  },
  (table) => [
    check(
      'promotion_targets_xor_chk',
      sql`(${table.productId} IS NOT NULL AND ${table.categoryId} IS NULL) OR (${table.productId} IS NULL AND ${table.categoryId} IS NOT NULL)`,
    ),
    uniqueIndex('promotion_targets_promo_product_uidx')
      .on(table.promotionId, table.productId)
      .where(sql`${table.productId} IS NOT NULL`),
    uniqueIndex('promotion_targets_promo_category_uidx')
      .on(table.promotionId, table.categoryId)
      .where(sql`${table.categoryId} IS NOT NULL`),
    index('promotion_targets_promo_idx').on(table.promotionId),
  ],
);

export type PromotionTargetRow = typeof promotionTargets.$inferSelect;
export type NewPromotionTargetRow = typeof promotionTargets.$inferInsert;

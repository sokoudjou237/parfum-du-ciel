import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { productSaleModeEnum, shippingFormatEnum } from './enums';

/**
 * Product collections / categories displayed in barre-categories-pilules and /collections/[slug].
 */
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('categories_active_sort_idx').on(table.isActive, table.sortOrder)],
);

export type CategoryRow = typeof categories.$inferSelect;
export type NewCategoryRow = typeof categories.$inferInsert;

/**
 * Flat V1 product catalog with soft-delete (deleted_at) and partial unique indexes on slug & sku.
 * All prices are integer TTC cents; weight is integer grams.
 */
export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    sku: text('sku').notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    description: text('description').notNull(),
    priceCents: integer('price_cents').notNull(),
    compareAtPriceCents: integer('compare_at_price_cents'),
    weightGrams: integer('weight_grams').notNull(),
    shippingFormat: shippingFormatEnum('shipping_format').notNull().default('STANDARD'),
    saleMode: productSaleModeEnum('sale_mode').notNull().default('CLASSIC'),
    stockQuantity: integer('stock_quantity').notNull().default(0),
    preorderQuota: integer('preorder_quota').notNull().default(0),
    preorderSoldCount: integer('preorder_sold_count').notNull().default(0),
    preorderShipWindow: text('preorder_ship_window'),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(3),
    isFeatured: boolean('is_featured').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('products_slug_active_uidx')
      .on(table.slug)
      .where(sql`${table.deletedAt} IS NULL`),
    uniqueIndex('products_sku_active_uidx')
      .on(table.sku)
      .where(sql`${table.deletedAt} IS NULL`),
    index('products_active_listing_idx').on(table.isActive, table.deletedAt, table.sortOrder),
    check('products_price_cents_chk', sql`${table.priceCents} >= 0`),
    check(
      'products_compare_at_price_chk',
      sql`${table.compareAtPriceCents} IS NULL OR ${table.compareAtPriceCents} >= ${table.priceCents}`,
    ),
    check('products_weight_grams_chk', sql`${table.weightGrams} > 0`),
    check('products_stock_quantity_chk', sql`${table.stockQuantity} >= 0`),
    check('products_preorder_quota_chk', sql`${table.preorderQuota} >= 0`),
    check('products_preorder_sold_count_chk', sql`${table.preorderSoldCount} >= 0`),
    check('products_low_stock_threshold_chk', sql`${table.lowStockThreshold} >= 0`),
  ],
);

export type ProductRow = typeof products.$inferSelect;
export type NewProductRow = typeof products.$inferInsert;

/**
 * Join table linking products to categories.
 */
export const productCategories = pgTable(
  'product_categories',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.categoryId] }),
    index('product_categories_category_idx').on(table.categoryId),
  ],
);

export type ProductCategoryRow = typeof productCategories.$inferSelect;
export type NewProductCategoryRow = typeof productCategories.$inferInsert;

/**
 * Product imagery persisted strictly via unique r2_key (resolved via resolveMediaUrl, zero SVG).
 */
export const productImages = pgTable(
  'product_images',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    r2Key: text('r2_key').notNull().unique(),
    altText: text('alt_text'),
    isDecorative: boolean('is_decorative').notNull().default(false),
    isPrimary: boolean('is_primary').notNull().default(false),
    isHoverAlt: boolean('is_hover_alt').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('product_images_product_sort_idx').on(table.productId, table.sortOrder)],
);

export type ProductImageRow = typeof productImages.$inferSelect;
export type NewProductImageRow = typeof productImages.$inferInsert;

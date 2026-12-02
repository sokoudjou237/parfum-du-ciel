import { desc, sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';
import { products } from './catalog';
import { productSaleModeEnum } from './enums';

/**
 * Immutable audit journal for all admin inventory, preorder quota, arrival,
 * and sale-mode switch mutations (AD-3).
 */
export const stockAdjustments = pgTable(
  'stock_adjustments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    adminUserId: uuid('admin_user_id').references(() => users.id, { onDelete: 'set null' }),
    saleMode: productSaleModeEnum('sale_mode').notNull(),
    delta: integer('delta').notNull(),
    reason: text('reason').notNull(),
    batchLabel: text('batch_label'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('stock_adjustments_product_created_idx').on(table.productId, desc(table.createdAt)),
    check('stock_adjustments_reason_chk', sql`char_length(${table.reason}) > 0`),
  ],
);

export type StockAdjustmentRow = typeof stockAdjustments.$inferSelect;
export type NewStockAdjustmentRow = typeof stockAdjustments.$inferInsert;

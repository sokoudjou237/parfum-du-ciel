import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Ephemeral rate-limit counters.
 * Migration MUST create this table as PostgreSQL UNLOGGED TABLE (relpersistence = 'u').
 */
export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(1),
  windowStart: timestamp('window_start', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export type RateLimitRow = typeof rateLimits.$inferSelect;
export type NewRateLimitRow = typeof rateLimits.$inferInsert;

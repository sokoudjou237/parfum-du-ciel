import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const EMAIL_LOG_TYPES = [
  'ORDER_CONFIRMATION',
  'PAYMENT_FAILED_OR_EXPIRED',
  'AUTO_REFUND',
  'NEW_ORDER_ALERT',
  'LOW_STOCK_ALERT',
  'PASSWORD_RESET',
] as const;
export type EmailLogType = (typeof EMAIL_LOG_TYPES)[number];

export const EMAIL_LOG_STATUSES = ['PENDING', 'SENT', 'FAILED'] as const;
export type EmailLogStatus = (typeof EMAIL_LOG_STATUSES)[number];

/**
 * Transactional email journal. `UNIQUE(type, related_id)` guarantees at most one
 * email per business event (order, checkout intent) even on webhook/cron replays.
 * Never stores the email body or any raw token.
 */
export const emailLogs = pgTable(
  'email_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    type: text('type').$type<EmailLogType>().notNull(),
    relatedId: uuid('related_id').notNull(),
    recipientEmail: text('recipient_email').notNull(),
    status: text('status').$type<EmailLogStatus>().notNull().default('PENDING'),
    providerMessageId: text('provider_message_id'),
    errorCode: text('error_code'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('email_logs_type_related_uidx').on(table.type, table.relatedId),
    index('email_logs_status_created_idx').on(table.status, table.createdAt),
    check(
      'email_logs_type_chk',
      sql`${table.type} IN ('ORDER_CONFIRMATION', 'PAYMENT_FAILED_OR_EXPIRED', 'AUTO_REFUND', 'NEW_ORDER_ALERT', 'LOW_STOCK_ALERT', 'PASSWORD_RESET')`,
    ),
    check(
      'email_logs_status_chk',
      sql`${table.status} IN ('PENDING', 'SENT', 'FAILED')`,
    ),
  ],
);

export type EmailLogRow = typeof emailLogs.$inferSelect;
export type NewEmailLogRow = typeof emailLogs.$inferInsert;

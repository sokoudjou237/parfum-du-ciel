import { and, eq } from 'drizzle-orm';
import { emailLogs } from '@/db/schema';
import type { EmailLogRepository } from '@/modules/notifications';
import { getDb } from './index';

function requireDb() {
  const db = getDb();
  if (!db) {
    throw new Error('DATABASE_URL is not configured');
  }
  return db;
}

export function createPgEmailLogRepository(): EmailLogRepository {
  return {
    async claim(input) {
      const db = requireDb();
      const inserted = await db
        .insert(emailLogs)
        .values({
          type: input.type,
          relatedId: input.relatedId,
          recipientEmail: input.recipientEmail,
          status: 'PENDING',
          createdAt: input.now,
          updatedAt: input.now,
        })
        .onConflictDoNothing({ target: [emailLogs.type, emailLogs.relatedId] })
        .returning({ id: emailLogs.id });
      if (inserted.length > 0) {
        return true;
      }
      // A previous attempt failed: take it over atomically (SENT / PENDING are never resent).
      const retaken = await db
        .update(emailLogs)
        .set({ status: 'PENDING', errorCode: null, updatedAt: input.now })
        .where(
          and(
            eq(emailLogs.type, input.type),
            eq(emailLogs.relatedId, input.relatedId),
            eq(emailLogs.status, 'FAILED'),
          ),
        )
        .returning({ id: emailLogs.id });
      return retaken.length > 0;
    },

    async markSent(input) {
      const db = requireDb();
      await db
        .update(emailLogs)
        .set({
          status: 'SENT',
          providerMessageId: input.providerMessageId,
          errorCode: null,
          sentAt: input.now,
          updatedAt: input.now,
        })
        .where(
          and(
            eq(emailLogs.type, input.type),
            eq(emailLogs.relatedId, input.relatedId),
            eq(emailLogs.status, 'PENDING'),
          ),
        );
    },

    async markFailed(input) {
      const db = requireDb();
      await db
        .update(emailLogs)
        .set({ status: 'FAILED', errorCode: input.errorCode, updatedAt: input.now })
        .where(
          and(
            eq(emailLogs.type, input.type),
            eq(emailLogs.relatedId, input.relatedId),
            eq(emailLogs.status, 'PENDING'),
          ),
        );
    },
  };
}

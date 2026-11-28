import { eq, sql } from 'drizzle-orm';
import { rateLimits } from '@/db/schema';
import type {
  RateLimitConsumeInput,
  RateLimitConsumeResult,
  RateLimitPeekInput,
  RateLimitPeekResult,
  RateLimitStore,
} from '@/ports';
import { getDb } from './index';

export function createPgRateLimitStore(): RateLimitStore {
  return {
    async peek(input: RateLimitPeekInput): Promise<RateLimitPeekResult> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }

      const now = input.now ?? new Date();
      const rows = await db
        .select({
          count: rateLimits.count,
          expiresAt: rateLimits.expiresAt,
        })
        .from(rateLimits)
        .where(eq(rateLimits.key, input.key))
        .limit(1);

      const row = rows[0];
      if (!row || row.expiresAt.getTime() <= now.getTime()) {
        return { allowed: true, count: 0 };
      }

      return {
        allowed: row.count < input.limit,
        count: row.count,
      };
    },

    async consume(input: RateLimitConsumeInput): Promise<RateLimitConsumeResult> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }

      const now = input.now ?? new Date();
      const expiresAt = new Date(now.getTime() + input.windowSeconds * 1000);
      const nowIso = now.toISOString();
      const expiresIso = expiresAt.toISOString();

      const rows = await db
        .insert(rateLimits)
        .values({
          key: input.key,
          count: 1,
          windowStart: now,
          expiresAt,
        })
        .onConflictDoUpdate({
          target: rateLimits.key,
          set: {
            count: sql`CASE WHEN ${rateLimits.expiresAt} <= ${nowIso}::timestamptz THEN 1 ELSE ${rateLimits.count} + 1 END`,
            windowStart: sql`CASE WHEN ${rateLimits.expiresAt} <= ${nowIso}::timestamptz THEN ${nowIso}::timestamptz ELSE ${rateLimits.windowStart} END`,
            expiresAt: sql`CASE WHEN ${rateLimits.expiresAt} <= ${nowIso}::timestamptz THEN ${expiresIso}::timestamptz ELSE ${rateLimits.expiresAt} END`,
          },
        })
        .returning({
          count: rateLimits.count,
          expiresAt: rateLimits.expiresAt,
        });

      const updated = rows[0];
      if (!updated) {
        throw new Error('Failed to update rate limit counter');
      }

      return {
        allowed: updated.count <= input.limit,
        count: updated.count,
        remaining: Math.max(0, input.limit - updated.count),
        resetAt: updated.expiresAt,
      };
    },
  };
}

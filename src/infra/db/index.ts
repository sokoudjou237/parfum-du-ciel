import { eq, sql } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { z } from 'zod';
import * as schema from '@/db/schema';
import { storeSettings, type StoreSettingsRow } from '@/db/schema';
import type { SettingsRepository } from '@/modules/settings';

const databaseUrlSchema = z.string().trim().min(1);

type DbClient = PostgresJsDatabase<typeof schema>;

interface GlobalDbState {
  pgClient?: ReturnType<typeof postgres>;
  drizzleDb?: DbClient;
  databaseUrl?: string;
}

const globalForDb = globalThis as typeof globalThis & {
  __pdcDbState?: GlobalDbState;
};

export function getDatabaseUrl(): string | null {
  const parsed = databaseUrlSchema.safeParse(process.env.DATABASE_URL);
  return parsed.success ? parsed.data : null;
}

export function getDb(): DbClient | null {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    return null;
  }

  const state = (globalForDb.__pdcDbState ??= {});
  if (state.drizzleDb && state.databaseUrl === databaseUrl) {
    return state.drizzleDb;
  }

  if (state.pgClient) {
    void state.pgClient.end().catch(() => {});
  }

  const client = postgres(databaseUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 2,
  });

  state.pgClient = client;
  state.databaseUrl = databaseUrl;
  state.drizzleDb = drizzle(client, { schema });
  return state.drizzleDb;
}

/** Raw postgres-js client (same pool as `getDb`), used for session-scoped advisory locks. */
export function getPgClient(): ReturnType<typeof postgres> | null {
  return getDb() ? (globalForDb.__pdcDbState?.pgClient ?? null) : null;
}

/**
 * Executes a bounded `SELECT 1` probe against PostgreSQL without leaking SQL traces.
 */
export async function pingDatabase(timeoutMs = 2500): Promise<boolean> {
  const db = getDb();
  if (!db) {
    return false;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const queryPromise = db
      .execute(sql`SELECT 1`)
      .then(() => true)
      .catch(() => {
        console.error('[health] database connectivity check failed');
        return false;
      });
    const timeoutPromise = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });

    return await Promise.race([queryPromise, timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export function createPgSettingsRepository(): SettingsRepository {
  return {
    async findSingleton(): Promise<StoreSettingsRow | null> {
      const db = getDb();
      if (!db) {
        return null;
      }

      const rows = await db
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.id, 1))
        .limit(1);

      return rows[0] ?? null;
    },

    async ping(): Promise<boolean> {
      return pingDatabase();
    },
  };
}

export { createPgCatalogRepository } from './catalog-repository';
export { createPgCheckoutRepository } from './checkout-repository';
export { createPgEmailLogRepository } from './email-log-repository';
export { createPgEditorialRepository } from './editorial-repository';
export { createPgInventoryRepository } from './inventory-repository';
export { createPgPricingRepository } from './pricing-repository';
export { createPgRateLimitStore } from './rate-limit';

import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { storeSettings } from './schema';

/**
 * Idempotent seed ensuring store_settings singleton (id = 1) exists.
 */
export async function seedStoreSettings(databaseUrl?: string): Promise<void> {
  if (databaseUrl === undefined && !process.env.DATABASE_URL?.trim() && fs.existsSync('.env')) {
    process.loadEnvFile('.env');
  }

  const resolvedUrl = (databaseUrl ?? process.env.DATABASE_URL ?? '').trim();
  if (!resolvedUrl) {
    throw new Error('DATABASE_URL is required to run seed');
  }

  const client = postgres(resolvedUrl, { max: 1 });
  const db = drizzle(client);

  try {
    await db
      .insert(storeSettings)
      .values({
        id: 1,
        storeName: 'PARFUM DU CIEL',
        brandSubtitle: 'Ministère des Femmes',
        contactEmail: 'contact@parfumduciel.fr',
        adminAlertEmail: 'contact@parfumduciel.fr',
        siret: null,
        instagramUrl: null,
        pickupSummary: "Retrait à l'atelier (Toulouse) — Offert",
        pickupAddress: null,
        pickupInstructions:
          "Toulouse — L'adresse exacte et les consignes de retrait vous sont communiquées dès que votre commande est prête.",
        reservationTtlMinutes: 10,
        vatEnabled: false,
        vatRateBps: 0,
        vatMention: 'TVA non applicable, art. 293 B du CGI',
      })
      .onConflictDoNothing({ target: storeSettings.id });
  } finally {
    await client.end();
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  path.basename(process.argv[1] ?? '') === 'seed.ts';

if (isDirectExecution) {
  seedStoreSettings()
    .then(() => {
      console.log('[seed] store_settings id=1 ensured');
      process.exit(0);
    })
    .catch((error: unknown) => {
      console.error('[seed] failed', error instanceof Error ? error.message : 'unknown error');
      process.exit(1);
    });
}

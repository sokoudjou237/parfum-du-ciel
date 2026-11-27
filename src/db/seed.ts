import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { DEFAULT_EDITORIAL_PAGES, EDITORIAL_PAGE_SLUGS } from './editorial-defaults';
import { editorialPages, storeSettings } from './schema';

/**
 * Idempotent seed ensuring store_settings singleton (id = 1) and the 5 fixed editorial pages exist.
 * Keeps editorial_banners empty so storefront home starts with the editorial #FAF9F7 fallback.
 */
export async function seedDatabase(databaseUrl?: string): Promise<void> {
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

    for (const slug of EDITORIAL_PAGE_SLUGS) {
      const page = DEFAULT_EDITORIAL_PAGES[slug];
      await db
        .insert(editorialPages)
        .values({
          slug: page.slug,
          title: page.title,
          subtitle: page.subtitle,
          bodyMarkdown: page.bodyMarkdown,
          seoDescription: page.seoDescription,
        })
        .onConflictDoNothing({ target: editorialPages.slug });
    }
  } finally {
    await client.end();
  }
}

export const seedStoreSettings = seedDatabase;

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  path.basename(process.argv[1] ?? '') === 'seed.ts';

if (isDirectExecution) {
  seedDatabase()
    .then(() => {
      console.log('[seed] store_settings id=1 and 5 editorial_pages ensured');
      process.exit(0);
    })
    .catch((error: unknown) => {
      console.error('[seed] failed', error instanceof Error ? error.message : 'unknown error');
      process.exit(1);
    });
}

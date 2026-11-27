import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Singleton store configuration table (id = 1) governing boutique identity,
 * Toulouse pickup defaults, reservation TTL, and VAT franchise settings.
 */
export const storeSettings = pgTable(
  'store_settings',
  {
    id: integer('id').primaryKey().default(1),
    storeName: text('store_name').notNull().default('PARFUM DU CIEL'),
    brandSubtitle: text('brand_subtitle').notNull().default('Ministère des Femmes'),
    contactEmail: text('contact_email').notNull().default('contact@parfumduciel.fr'),
    adminAlertEmail: text('admin_alert_email').notNull().default('contact@parfumduciel.fr'),
    siret: text('siret'),
    instagramUrl: text('instagram_url'),
    pickupSummary: text('pickup_summary')
      .notNull()
      .default("Retrait à l'atelier (Toulouse) — Offert"),
    pickupAddress: text('pickup_address'),
    pickupInstructions: text('pickup_instructions')
      .notNull()
      .default(
        "Toulouse — L'adresse exacte et les consignes de retrait vous sont communiquées dès que votre commande est prête.",
      ),
    reservationTtlMinutes: integer('reservation_ttl_minutes').notNull().default(10),
    vatEnabled: boolean('vat_enabled').notNull().default(false),
    vatRateBps: integer('vat_rate_bps').notNull().default(0),
    vatMention: text('vat_mention')
      .notNull()
      .default('TVA non applicable, art. 293 B du CGI'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('store_settings_singleton_chk', sql`${table.id} = 1`)],
);

export type StoreSettingsRow = typeof storeSettings.$inferSelect;
export type NewStoreSettingsRow = typeof storeSettings.$inferInsert;

CREATE TABLE "store_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"store_name" text DEFAULT 'PARFUM DU CIEL' NOT NULL,
	"brand_subtitle" text DEFAULT 'Ministère des Femmes' NOT NULL,
	"contact_email" text DEFAULT 'contact@parfumduciel.fr' NOT NULL,
	"admin_alert_email" text DEFAULT 'contact@parfumduciel.fr' NOT NULL,
	"siret" text,
	"instagram_url" text,
	"pickup_summary" text DEFAULT 'Retrait à l''atelier (Toulouse) — Offert' NOT NULL,
	"pickup_address" text,
	"pickup_instructions" text DEFAULT 'Toulouse — L''adresse exacte et les consignes de retrait vous sont communiquées dès que votre commande est prête.' NOT NULL,
	"reservation_ttl_minutes" integer DEFAULT 10 NOT NULL,
	"vat_enabled" boolean DEFAULT false NOT NULL,
	"vat_rate_bps" integer DEFAULT 0 NOT NULL,
	"vat_mention" text DEFAULT 'TVA non applicable, art. 293 B du CGI' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_settings_singleton_chk" CHECK ("store_settings"."id" = 1)
);

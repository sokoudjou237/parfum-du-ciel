CREATE TYPE "public"."shipping_carrier_method" AS ENUM('LOCAL_PICKUP', 'HOME_STANDARD', 'HOME_TRACKED', 'RELAY_POINT');--> statement-breakpoint
CREATE TYPE "public"."shipping_customs_mode" AS ENUM('NONE', 'AT_ARRIVAL', 'SURCHARGE_INCLUDED');--> statement-breakpoint
CREATE TYPE "public"."shipping_zone_code" AS ENUM('LOCAL_TOULOUSE', 'FR_METRO', 'DROM_971_976', 'INTL_MAURICE_MADAGASCAR', 'INTL_WORLD');--> statement-breakpoint
CREATE TABLE "shipping_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"zone_id" uuid NOT NULL,
	"carrier_method" "shipping_carrier_method" NOT NULL,
	"label" text NOT NULL,
	"format_filter" "shipping_format" DEFAULT 'STANDARD' NOT NULL,
	"min_weight_grams" integer DEFAULT 0 NOT NULL,
	"max_weight_grams" integer NOT NULL,
	"price_cents" integer NOT NULL,
	"estimated_days_label" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipping_rates_weight_range_chk" CHECK ("shipping_rates"."min_weight_grams" >= 0 AND "shipping_rates"."max_weight_grams" >= "shipping_rates"."min_weight_grams"),
	CONSTRAINT "shipping_rates_price_cents_chk" CHECK ("shipping_rates"."price_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "shipping_zones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" "shipping_zone_code" NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"country_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"postal_prefixes" text[] DEFAULT '{}'::text[] NOT NULL,
	"free_shipping_threshold_cents" integer,
	"customs_mode" "shipping_customs_mode" DEFAULT 'NONE' NOT NULL,
	"customs_surcharge_cents" integer DEFAULT 0 NOT NULL,
	"customs_notice" text,
	"pickup_district" text,
	"pickup_instructions" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipping_zones_code_unique" UNIQUE("code"),
	CONSTRAINT "shipping_zones_free_threshold_chk" CHECK ("shipping_zones"."free_shipping_threshold_cents" IS NULL OR "shipping_zones"."free_shipping_threshold_cents" >= 0),
	CONSTRAINT "shipping_zones_customs_surcharge_chk" CHECK ("shipping_zones"."customs_surcharge_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "shipping_rates" ADD CONSTRAINT "shipping_rates_zone_id_shipping_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."shipping_zones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipping_rates_zone_lookup_idx" ON "shipping_rates" USING btree ("zone_id","is_active","format_filter","min_weight_grams","max_weight_grams");--> statement-breakpoint
CREATE INDEX "shipping_zones_active_sort_idx" ON "shipping_zones" USING btree ("is_active","sort_order");
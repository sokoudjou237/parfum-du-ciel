CREATE TYPE "public"."checkout_intent_status" AS ENUM('INITIATED', 'PAYMENT_CREATED', 'CONFIRMED', 'EXPIRED', 'EXPIRED_RECOVERY_CONFIRMED', 'EXPIRED_REFUNDED', 'OVERSOLD_REFUNDED', 'RELEASED');--> statement-breakpoint
CREATE TYPE "public"."order_type" AS ENUM('CLASSIC', 'PREORDER', 'MIXED');--> statement-breakpoint
CREATE TYPE "public"."promotion_redemption_status" AS ENUM('RESERVED', 'CONFIRMED', 'RELEASED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."stock_reservation_status" AS ENUM('RESERVED', 'CONFIRMED', 'RELEASED', 'EXPIRED');--> statement-breakpoint
CREATE TABLE "checkout_intents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"checkout_session_token_hash" text NOT NULL,
	"recovery_token_hash" text NOT NULL,
	"user_id" uuid,
	"guest_email" text NOT NULL,
	"customer_key_hash" text NOT NULL,
	"status" "checkout_intent_status" DEFAULT 'INITIATED' NOT NULL,
	"order_type" "order_type" NOT NULL,
	"consolidated_ship_window" text,
	"payment_intent_id" text,
	"cgv_accepted_at" timestamp with time zone NOT NULL,
	"shipping_zone_code" "shipping_zone_code" NOT NULL,
	"shipping_carrier_method" "shipping_carrier_method" NOT NULL,
	"shipping_rate_id" uuid,
	"promo_code" text,
	"promotion_id" uuid,
	"subtotal_cents" integer NOT NULL,
	"auto_discount_cents" integer DEFAULT 0 NOT NULL,
	"promo_discount_cents" integer DEFAULT 0 NOT NULL,
	"total_discount_cents" integer DEFAULT 0 NOT NULL,
	"shipping_cents" integer DEFAULT 0 NOT NULL,
	"customs_surcharge_cents" integer DEFAULT 0 NOT NULL,
	"shipping_total_cents" integer DEFAULT 0 NOT NULL,
	"total_ttc_cents" integer NOT NULL,
	"total_ht_cents" integer NOT NULL,
	"vat_cents" integer DEFAULT 0 NOT NULL,
	"vat_enabled" boolean DEFAULT false NOT NULL,
	"vat_rate_bps" integer DEFAULT 0 NOT NULL,
	"vat_mention" text NOT NULL,
	"currency" text DEFAULT 'eur' NOT NULL,
	"items_snapshot_json" jsonb NOT NULL,
	"customer_snapshot_json" jsonb NOT NULL,
	"shipping_snapshot_json" jsonb NOT NULL,
	"pricing_snapshot_json" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkout_intents_session_hash_chk" CHECK (char_length("checkout_intents"."checkout_session_token_hash") > 0),
	CONSTRAINT "checkout_intents_recovery_hash_chk" CHECK (char_length("checkout_intents"."recovery_token_hash") > 0),
	CONSTRAINT "checkout_intents_currency_chk" CHECK ("checkout_intents"."currency" = 'eur'),
	CONSTRAINT "checkout_intents_amounts_chk" CHECK ("checkout_intents"."subtotal_cents" >= 0 AND "checkout_intents"."auto_discount_cents" >= 0 AND "checkout_intents"."promo_discount_cents" >= 0 AND "checkout_intents"."total_discount_cents" >= 0 AND "checkout_intents"."shipping_cents" >= 0 AND "checkout_intents"."customs_surcharge_cents" >= 0 AND "checkout_intents"."shipping_total_cents" >= 0 AND "checkout_intents"."total_ttc_cents" >= 0 AND "checkout_intents"."total_ht_cents" >= 0 AND "checkout_intents"."vat_cents" >= 0 AND "checkout_intents"."vat_rate_bps" >= 0)
);
--> statement-breakpoint
CREATE TABLE "promotion_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"promotion_id" uuid NOT NULL,
	"checkout_intent_id" uuid NOT NULL,
	"order_id" uuid,
	"checkout_session_token_hash" text NOT NULL,
	"customer_key_hash" text NOT NULL,
	"discount_cents" integer DEFAULT 0 NOT NULL,
	"status" "promotion_redemption_status" DEFAULT 'RESERVED' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotion_redemptions_discount_chk" CHECK ("promotion_redemptions"."discount_cents" >= 0),
	CONSTRAINT "promotion_redemptions_customer_key_chk" CHECK (char_length("promotion_redemptions"."customer_key_hash") > 0)
);
--> statement-breakpoint
CREATE TABLE "stock_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"checkout_intent_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"checkout_session_token_hash" text NOT NULL,
	"reserved_pool" "product_sale_mode" NOT NULL,
	"quantity" integer NOT NULL,
	"status" "stock_reservation_status" DEFAULT 'RESERVED' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_reservations_quantity_chk" CHECK ("stock_reservations"."quantity" > 0),
	CONSTRAINT "stock_reservations_session_hash_chk" CHECK (char_length("stock_reservations"."checkout_session_token_hash") > 0)
);
--> statement-breakpoint
ALTER TABLE "promotions" ADD COLUMN "max_uses_per_customer" integer;--> statement-breakpoint
ALTER TABLE "checkout_intents" ADD CONSTRAINT "checkout_intents_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_checkout_intent_id_checkout_intents_id_fk" FOREIGN KEY ("checkout_intent_id") REFERENCES "public"."checkout_intents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_checkout_intent_id_checkout_intents_id_fk" FOREIGN KEY ("checkout_intent_id") REFERENCES "public"."checkout_intents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "checkout_intents_recovery_token_uidx" ON "checkout_intents" USING btree ("recovery_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "checkout_intents_payment_intent_uidx" ON "checkout_intents" USING btree ("payment_intent_id") WHERE "checkout_intents"."payment_intent_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "checkout_intents_session_status_idx" ON "checkout_intents" USING btree ("checkout_session_token_hash","status");--> statement-breakpoint
CREATE INDEX "checkout_intents_status_expires_idx" ON "checkout_intents" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "checkout_intents_customer_key_idx" ON "checkout_intents" USING btree ("customer_key_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "promotion_redemptions_intent_promo_uidx" ON "promotion_redemptions" USING btree ("checkout_intent_id","promotion_id");--> statement-breakpoint
CREATE INDEX "promotion_redemptions_promo_status_expires_idx" ON "promotion_redemptions" USING btree ("promotion_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "promotion_redemptions_promo_customer_status_idx" ON "promotion_redemptions" USING btree ("promotion_id","customer_key_hash","status","expires_at");--> statement-breakpoint
CREATE INDEX "promotion_redemptions_session_status_idx" ON "promotion_redemptions" USING btree ("checkout_session_token_hash","status");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_reservations_intent_product_uidx" ON "stock_reservations" USING btree ("checkout_intent_id","product_id");--> statement-breakpoint
CREATE INDEX "stock_reservations_active_lookup_idx" ON "stock_reservations" USING btree ("product_id","status","reserved_pool","expires_at");--> statement-breakpoint
CREATE INDEX "stock_reservations_session_status_idx" ON "stock_reservations" USING btree ("checkout_session_token_hash","status");--> statement-breakpoint
CREATE INDEX "stock_reservations_status_expires_idx" ON "stock_reservations" USING btree ("status","expires_at");--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_max_uses_per_customer_chk" CHECK ("promotions"."max_uses_per_customer" IS NULL OR "promotions"."max_uses_per_customer" > 0);
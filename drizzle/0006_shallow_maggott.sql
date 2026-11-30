CREATE TYPE "public"."order_status" AS ENUM('PAID', 'PREORDER_PAID', 'PREPARING', 'SHIPPED', 'DELIVERED', 'CANCELED', 'REFUNDED');--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid,
	"slug" text NOT NULL,
	"sku" text NOT NULL,
	"title" text NOT NULL,
	"unit_price_cents" integer NOT NULL,
	"quantity" integer NOT NULL,
	"reserved_pool" "product_sale_mode" NOT NULL,
	"ship_window" text,
	"weight_grams" integer NOT NULL,
	"shipping_format" "shipping_format" NOT NULL,
	"line_subtotal_cents" integer NOT NULL,
	"line_auto_discount_cents" integer DEFAULT 0 NOT NULL,
	"line_promo_discount_cents" integer DEFAULT 0 NOT NULL,
	"line_total_cents" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_items_quantity_chk" CHECK ("order_items"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_number" text NOT NULL,
	"checkout_intent_id" uuid,
	"user_id" uuid,
	"guest_email" text NOT NULL,
	"status" "order_status" NOT NULL,
	"order_type" "order_type" NOT NULL,
	"consolidated_ship_window" text,
	"payment_intent_id" text NOT NULL,
	"tracking_token_hash" text NOT NULL,
	"shipping_zone_code" "shipping_zone_code" NOT NULL,
	"shipping_carrier_method" "shipping_carrier_method" NOT NULL,
	"promo_code" text,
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
	"customer_snapshot_json" jsonb NOT NULL,
	"shipping_snapshot_json" jsonb NOT NULL,
	"pricing_snapshot_json" jsonb NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_currency_chk" CHECK ("orders"."currency" = 'eur'),
	CONSTRAINT "orders_total_chk" CHECK ("orders"."total_ttc_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "payment_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"payment_intent_id" text,
	"checkout_intent_id" uuid,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"payment_intent_id" text,
	"outcome" text,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_checkout_intent_id_checkout_intents_id_fk" FOREIGN KEY ("checkout_intent_id") REFERENCES "public"."checkout_intents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_incidents" ADD CONSTRAINT "payment_incidents_checkout_intent_id_checkout_intents_id_fk" FOREIGN KEY ("checkout_intent_id") REFERENCES "public"."checkout_intents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_product_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_order_number_uidx" ON "orders" USING btree ("order_number");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_checkout_intent_uidx" ON "orders" USING btree ("checkout_intent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_tracking_token_hash_uidx" ON "orders" USING btree ("tracking_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_payment_intent_uidx" ON "orders" USING btree ("payment_intent_id");--> statement-breakpoint
CREATE INDEX "orders_user_id_idx" ON "orders" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "orders_status_created_idx" ON "orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "payment_incidents_status_idx" ON "payment_incidents" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "payment_incidents_payment_intent_idx" ON "payment_incidents" USING btree ("payment_intent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_events_provider_event_uidx" ON "webhook_events" USING btree ("provider","event_id");--> statement-breakpoint
CREATE INDEX "webhook_events_payment_intent_idx" ON "webhook_events" USING btree ("payment_intent_id");
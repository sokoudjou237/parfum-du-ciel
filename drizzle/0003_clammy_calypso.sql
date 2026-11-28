CREATE TYPE "public"."promotion_discount_type" AS ENUM('PERCENT', 'FIXED_CENTS');--> statement-breakpoint
CREATE TYPE "public"."promotion_scope" AS ENUM('PRODUCT', 'CATEGORY', 'CART');--> statement-breakpoint
CREATE TABLE "promotion_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"promotion_id" uuid NOT NULL,
	"product_id" uuid,
	"category_id" uuid,
	CONSTRAINT "promotion_targets_xor_chk" CHECK (("promotion_targets"."product_id" IS NOT NULL AND "promotion_targets"."category_id" IS NULL) OR ("promotion_targets"."product_id" IS NULL AND "promotion_targets"."category_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"code" text,
	"scope" "promotion_scope" NOT NULL,
	"discount_type" "promotion_discount_type" NOT NULL,
	"discount_value" integer NOT NULL,
	"min_subtotal_cents" integer DEFAULT 0 NOT NULL,
	"max_uses" integer,
	"used_count" integer DEFAULT 0 NOT NULL,
	"is_stackable" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotions_code_upper_chk" CHECK ("promotions"."code" IS NULL OR ("promotions"."code" = UPPER(BTRIM("promotions"."code")) AND BTRIM("promotions"."code") <> '')),
	CONSTRAINT "promotions_discount_value_chk" CHECK ("promotions"."discount_value" > 0 AND ("promotions"."discount_type" <> 'PERCENT' OR "promotions"."discount_value" <= 10000)),
	CONSTRAINT "promotions_min_subtotal_chk" CHECK ("promotions"."min_subtotal_cents" >= 0),
	CONSTRAINT "promotions_max_uses_chk" CHECK ("promotions"."max_uses" IS NULL OR "promotions"."max_uses" > 0),
	CONSTRAINT "promotions_used_count_chk" CHECK ("promotions"."used_count" >= 0),
	CONSTRAINT "promotions_dates_chk" CHECK ("promotions"."starts_at" IS NULL OR "promotions"."ends_at" IS NULL OR "promotions"."ends_at" >= "promotions"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "promotion_targets" ADD CONSTRAINT "promotion_targets_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_targets" ADD CONSTRAINT "promotion_targets_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_targets" ADD CONSTRAINT "promotion_targets_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "promotion_targets_promo_product_uidx" ON "promotion_targets" USING btree ("promotion_id","product_id") WHERE "promotion_targets"."product_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "promotion_targets_promo_category_uidx" ON "promotion_targets" USING btree ("promotion_id","category_id") WHERE "promotion_targets"."category_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "promotion_targets_promo_idx" ON "promotion_targets" USING btree ("promotion_id");--> statement-breakpoint
CREATE UNIQUE INDEX "promotions_code_uidx" ON "promotions" USING btree ("code") WHERE "promotions"."code" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "promotions_active_window_idx" ON "promotions" USING btree ("is_active","code","starts_at","ends_at");
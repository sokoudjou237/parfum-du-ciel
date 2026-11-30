CREATE TABLE "email_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text NOT NULL,
	"related_id" uuid NOT NULL,
	"recipient_email" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"provider_message_id" text,
	"error_code" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_logs_type_chk" CHECK ("email_logs"."type" IN ('ORDER_CONFIRMATION', 'PAYMENT_FAILED_OR_EXPIRED', 'AUTO_REFUND')),
	CONSTRAINT "email_logs_status_chk" CHECK ("email_logs"."status" IN ('PENDING', 'SENT', 'FAILED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "email_logs_type_related_uidx" ON "email_logs" USING btree ("type","related_id");--> statement-breakpoint
CREATE INDEX "email_logs_status_created_idx" ON "email_logs" USING btree ("status","created_at");
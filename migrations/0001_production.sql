CREATE TABLE IF NOT EXISTS "handled_requests" (
	"user_id" varchar NOT NULL,
	"key" varchar NOT NULL,
	"status" integer,
	"response" json,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "handled_requests_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role" text DEFAULT 'user' NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "handled_requests_created_idx" ON "handled_requests" USING btree ("created_at");
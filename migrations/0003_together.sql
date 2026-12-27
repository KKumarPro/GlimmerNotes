CREATE TABLE "avatars" (
	"user_id" varchar PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"data" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_stats" (
	"user_id" varchar NOT NULL,
	"day" date NOT NULL,
	"messages" integer DEFAULT 0 NOT NULL,
	"memories" integer DEFAULT 0 NOT NULL,
	"care" integer DEFAULT 0 NOT NULL,
	"games" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_stats_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "friends" ADD COLUMN "points" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "friends" ADD COLUMN "points_today" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "shared_with_id" varchar;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "health" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "hatches_at" timestamp;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "last_warmed" timestamp;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "stats_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "owner_cared_at" timestamp;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "partner_cared_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "timezone" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE "avatars" ADD CONSTRAINT "avatars_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_stats" ADD CONSTRAINT "daily_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memories" ADD CONSTRAINT "memories_shared_with_id_users_id_fk" FOREIGN KEY ("shared_with_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memories_shared_with_idx" ON "memories" USING btree ("shared_with_id");--> statement-breakpoint
-- Friends who already have a streak don't start from nothing.
UPDATE "friends" SET "points" = 10 + 10 * coalesce("streak_count", 0) WHERE "status" = 'accepted';--> statement-breakpoint
-- The graph on the dashboard starts with what is known about earlier days.
INSERT INTO "daily_stats" ("user_id", "day", "memories", "care", "games")
SELECT "user_id", "created_at"::date,
	count(*) FILTER (WHERE "type" = 'memory_shared'),
	count(*) FILTER (WHERE "type" = 'pet_interaction'),
	count(*) FILTER (WHERE "type" = 'game_played')
FROM "activities" WHERE "created_at" > now() - interval '60 days'
GROUP BY "user_id", "created_at"::date;

CREATE SCHEMA "bg_shortlist";
--> statement-breakpoint
CREATE TYPE "bg_shortlist"."game_source" AS ENUM('filter', 'organizer');--> statement-breakpoint
CREATE TYPE "bg_shortlist"."shortlist_status" AS ENUM('draft', 'open');--> statement-breakpoint
CREATE TABLE "bg_shortlist"."filter_references" (
	"filter_id" uuid NOT NULL,
	"referenced_filter_id" uuid NOT NULL,
	CONSTRAINT "filter_references_filter_id_referenced_filter_id_pk" PRIMARY KEY("filter_id","referenced_filter_id")
);
--> statement-breakpoint
ALTER TABLE "bg_shortlist"."filter_references" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bg_shortlist"."interests" (
	"participant_id" uuid NOT NULL,
	"bgg_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interests_participant_id_bgg_id_pk" PRIMARY KEY("participant_id","bgg_id")
);
--> statement-breakpoint
ALTER TABLE "bg_shortlist"."interests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bg_shortlist"."participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shortlist_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"device_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "participants_shortlist_device_unique" UNIQUE("shortlist_id","device_token"),
	CONSTRAINT "participants_name_trimmed_1_to_40" CHECK ("bg_shortlist"."participants"."name" = btrim("bg_shortlist"."participants"."name") and char_length("bg_shortlist"."participants"."name") between 1 and 40),
	CONSTRAINT "participants_color_in_palette" CHECK ("bg_shortlist"."participants"."color" in ('red', 'orange', 'amber', 'lime', 'green', 'teal', 'cyan', 'blue', 'indigo', 'violet', 'pink', 'brown'))
);
--> statement-breakpoint
ALTER TABLE "bg_shortlist"."participants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bg_shortlist"."saved_filters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"definition" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"definition_updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bg_shortlist"."saved_filters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bg_shortlist"."settings" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"sufficient_votes" integer DEFAULT 5 NOT NULL,
	"chip_criteria" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"time_zone" text DEFAULT 'America/Los_Angeles' NOT NULL,
	CONSTRAINT "settings_single_row" CHECK ("bg_shortlist"."settings"."id"),
	CONSTRAINT "settings_sufficient_votes_positive" CHECK ("bg_shortlist"."settings"."sufficient_votes" >= 1)
);
--> statement-breakpoint
ALTER TABLE "bg_shortlist"."settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bg_shortlist"."shortlist_games" (
	"shortlist_id" uuid NOT NULL,
	"bgg_id" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"added_by" "bg_shortlist"."game_source" NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shortlist_games_shortlist_id_bgg_id_pk" PRIMARY KEY("shortlist_id","bgg_id")
);
--> statement-breakpoint
ALTER TABLE "bg_shortlist"."shortlist_games" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bg_shortlist"."shortlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_token" text DEFAULT replace(gen_random_uuid()::text, '-', '') NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"location" text,
	"note" text,
	"status" "bg_shortlist"."shortlist_status" DEFAULT 'draft' NOT NULL,
	"source_filter_id" uuid,
	"filter_definition" jsonb NOT NULL,
	"filter_applied_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shortlists_share_token_unique" UNIQUE("share_token"),
	CONSTRAINT "shortlists_end_date_not_before_start_date" CHECK ("bg_shortlist"."shortlists"."end_date" >= "bg_shortlist"."shortlists"."start_date")
);
--> statement-breakpoint
ALTER TABLE "bg_shortlist"."shortlists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bg_shortlist"."filter_references" ADD CONSTRAINT "filter_references_filter_id_saved_filters_id_fk" FOREIGN KEY ("filter_id") REFERENCES "bg_shortlist"."saved_filters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bg_shortlist"."filter_references" ADD CONSTRAINT "filter_references_referenced_filter_id_saved_filters_id_fk" FOREIGN KEY ("referenced_filter_id") REFERENCES "bg_shortlist"."saved_filters"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bg_shortlist"."interests" ADD CONSTRAINT "interests_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "bg_shortlist"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bg_shortlist"."participants" ADD CONSTRAINT "participants_shortlist_id_shortlists_id_fk" FOREIGN KEY ("shortlist_id") REFERENCES "bg_shortlist"."shortlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bg_shortlist"."shortlist_games" ADD CONSTRAINT "shortlist_games_shortlist_id_shortlists_id_fk" FOREIGN KEY ("shortlist_id") REFERENCES "bg_shortlist"."shortlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bg_shortlist"."shortlists" ADD CONSTRAINT "shortlists_source_filter_id_saved_filters_id_fk" FOREIGN KEY ("source_filter_id") REFERENCES "bg_shortlist"."saved_filters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "filter_references_all_authenticated" ON "bg_shortlist"."filter_references" AS PERMISSIVE FOR ALL TO "authenticated" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "interests_all_authenticated" ON "bg_shortlist"."interests" AS PERMISSIVE FOR ALL TO "authenticated" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "participants_all_authenticated" ON "bg_shortlist"."participants" AS PERMISSIVE FOR ALL TO "authenticated" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "saved_filters_all_authenticated" ON "bg_shortlist"."saved_filters" AS PERMISSIVE FOR ALL TO "authenticated" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "settings_all_authenticated" ON "bg_shortlist"."settings" AS PERMISSIVE FOR ALL TO "authenticated" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "shortlist_games_all_authenticated" ON "bg_shortlist"."shortlist_games" AS PERMISSIVE FOR ALL TO "authenticated" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "shortlists_all_authenticated" ON "bg_shortlist"."shortlists" AS PERMISSIVE FOR ALL TO "authenticated" USING (true) WITH CHECK (true);
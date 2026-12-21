ALTER TABLE "bg_shortlist"."settings" ALTER COLUMN "chip_criteria" SET DEFAULT '["collectionStatus","recommendedPlayerCount","playingTime"]'::jsonb;--> statement-breakpoint
-- Only an empty setting changes. A setting that the organizer chose stays.
UPDATE "bg_shortlist"."settings" SET "chip_criteria" = '["collectionStatus","recommendedPlayerCount","playingTime"]'::jsonb WHERE "chip_criteria" = '[]'::jsonb;

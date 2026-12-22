ALTER TABLE "bg_shortlist"."interests" RENAME TO "votes";--> statement-breakpoint
ALTER TABLE "bg_shortlist"."votes" RENAME CONSTRAINT "interests_participant_id_participants_id_fk" TO "votes_participant_id_participants_id_fk";--> statement-breakpoint
ALTER TABLE "bg_shortlist"."votes" RENAME CONSTRAINT "interests_participant_id_bgg_id_pk" TO "votes_participant_id_bgg_id_pk";--> statement-breakpoint
ALTER POLICY "interests_all_authenticated" ON "bg_shortlist"."votes" RENAME TO "votes_all_authenticated";--> statement-breakpoint
ALTER TABLE "bg_shortlist"."votes" ADD COLUMN "vote" smallint NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE "bg_shortlist"."votes" ALTER COLUMN "vote" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "bg_shortlist"."votes" ADD CONSTRAINT "votes_vote_is_up_or_down" CHECK ("bg_shortlist"."votes"."vote" in (-1, 1));

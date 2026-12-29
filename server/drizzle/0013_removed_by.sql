ALTER TABLE "bg_shortlist"."shortlist_games" ADD COLUMN "removed_by" "bg_shortlist"."game_source";--> statement-breakpoint
-- An update removes games and sets filter_applied_at in one transaction, so both times are equal.
-- Every other game that is out counts as removed by hand: older removals do not say who did them.
UPDATE "bg_shortlist"."shortlist_games" sg
SET "removed_by" = CASE
  WHEN sg.added_by = 'filter' AND sg.changed_at = s.filter_applied_at THEN 'filter'
  ELSE 'organizer'
END::"bg_shortlist"."game_source"
FROM "bg_shortlist"."shortlists" s
WHERE s.id = sg.shortlist_id AND NOT sg.is_active;

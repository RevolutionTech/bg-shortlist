-- where-to-play runs the same statements, so either repository can run first. `postgres` is not a
-- superuser on Supabase, so it needs the explicit grant to switch to the role.
do $$
begin
  if not exists (select from pg_roles where rolname = 'bg_shortlist_organizer') then
    create role bg_shortlist_organizer nologin;
  end if;
  execute format('grant bg_shortlist_organizer to %I with inherit false, set true', current_user);
end
$$;--> statement-breakpoint
DROP POLICY "filter_references_all_authenticated" ON "bg_shortlist"."filter_references" CASCADE;--> statement-breakpoint
DROP POLICY "participants_all_authenticated" ON "bg_shortlist"."participants" CASCADE;--> statement-breakpoint
DROP POLICY "saved_filters_all_authenticated" ON "bg_shortlist"."saved_filters" CASCADE;--> statement-breakpoint
DROP POLICY "settings_all_authenticated" ON "bg_shortlist"."settings" CASCADE;--> statement-breakpoint
DROP POLICY "shortlist_games_all_authenticated" ON "bg_shortlist"."shortlist_games" CASCADE;--> statement-breakpoint
DROP POLICY "shortlists_all_authenticated" ON "bg_shortlist"."shortlists" CASCADE;--> statement-breakpoint
DROP POLICY "votes_all_authenticated" ON "bg_shortlist"."votes" CASCADE;--> statement-breakpoint
CREATE POLICY "filter_references_all_organizer" ON "bg_shortlist"."filter_references" AS PERMISSIVE FOR ALL TO "bg_shortlist_organizer" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "participants_all_organizer" ON "bg_shortlist"."participants" AS PERMISSIVE FOR ALL TO "bg_shortlist_organizer" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "saved_filters_all_organizer" ON "bg_shortlist"."saved_filters" AS PERMISSIVE FOR ALL TO "bg_shortlist_organizer" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "settings_all_organizer" ON "bg_shortlist"."settings" AS PERMISSIVE FOR ALL TO "bg_shortlist_organizer" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "shortlist_games_all_organizer" ON "bg_shortlist"."shortlist_games" AS PERMISSIVE FOR ALL TO "bg_shortlist_organizer" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "shortlists_all_organizer" ON "bg_shortlist"."shortlists" AS PERMISSIVE FOR ALL TO "bg_shortlist_organizer" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "votes_all_organizer" ON "bg_shortlist"."votes" AS PERMISSIVE FOR ALL TO "bg_shortlist_organizer" USING (true) WITH CHECK (true);--> statement-breakpoint
GRANT USAGE ON SCHEMA "bg_shortlist" TO "bg_shortlist_organizer";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "bg_shortlist" TO "bg_shortlist_organizer";--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "bg_shortlist"."shortlist_phase"("bg_shortlist"."shortlist_status", date) TO "bg_shortlist_organizer";--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "bg_shortlist"."game_details"(integer) TO "bg_shortlist_organizer";--> statement-breakpoint
-- Any person with a Google account can get the `authenticated` role of the shared Supabase project.
REVOKE ALL ON ALL TABLES IN SCHEMA "bg_shortlist" FROM "authenticated";--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "bg_shortlist" FROM "authenticated";--> statement-breakpoint
REVOKE ALL ON SCHEMA "bg_shortlist" FROM "authenticated";--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "bg_shortlist_api" FROM "authenticated";--> statement-breakpoint
REVOKE ALL ON SCHEMA "bg_shortlist_api" FROM "authenticated";

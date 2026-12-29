-- One game with the data that the lists leave out. The organizer calls it for any game. The
-- participant function below calls it for the games of one shortlist.
CREATE FUNCTION "bg_shortlist"."game_details"(p_bgg_id integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'bggId', g.bgg_id,
    'description', g.description,
    'mechanics', COALESCE((
      SELECT jsonb_agg(m.name ORDER BY m.name)
      FROM "bgg"."game_mechanics" gm
      JOIN "bgg"."mechanics" m ON m.id = gm.mechanic_id
      WHERE gm.bgg_id = g.bgg_id
    ), '[]'::jsonb),
    -- The rules for best and recommended are those of the filter (server/src/filters/compile.ts).
    'playerCounts', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'players', pv.player_count,
          'isPlus', pv.is_plus,
          'isBest', pv.best_votes > pv.recommended_votes
            AND pv.best_votes > pv.not_recommended_votes,
          'isRecommended', pv.not_recommended_votes * 100
            < 15 * (pv.best_votes + pv.recommended_votes + pv.not_recommended_votes)
        )
        ORDER BY pv.player_count, pv.is_plus
      )
      FROM "bgg"."player_count_votes" pv
      WHERE pv.bgg_id = g.bgg_id
        AND pv.best_votes + pv.recommended_votes + pv.not_recommended_votes
          >= (SELECT sufficient_votes FROM "bg_shortlist"."settings")
    ), '[]'::jsonb)
  )
  FROM "bgg"."games" g
  WHERE g.bgg_id = p_bgg_id
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION "bg_shortlist"."game_details"(integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "bg_shortlist"."game_details"(integer) TO "authenticated";--> statement-breakpoint
CREATE FUNCTION "bg_shortlist_api"."get_game_details"(p_share_token text, p_bgg_id integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "bg_shortlist"."shortlists" s
    JOIN "bg_shortlist"."shortlist_games" sg ON sg.shortlist_id = s.id
    WHERE s.share_token = p_share_token
      AND "bg_shortlist"."shortlist_phase"(s.status, s.end_date) <> 'draft'
      AND sg.bgg_id = p_bgg_id AND sg.is_active
  ) THEN
    RETURN NULL;
  END IF;
  RETURN "bg_shortlist"."game_details"(p_bgg_id);
END
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION "bg_shortlist_api"."get_game_details"(text, integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "bg_shortlist_api"."get_game_details"(text, integer) TO "anon", "authenticated";

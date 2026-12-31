-- Adds the primary publisher and the categories. OR REPLACE keeps the grants of the function.
CREATE OR REPLACE FUNCTION "bg_shortlist"."game_details"(p_bgg_id integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'bggId', g.bgg_id,
    'description', g.description,
    'primaryPublisher', (
      SELECT p.name FROM "bgg"."publishers" p WHERE p.id = g.primary_publisher_id
    ),
    'categories', COALESCE((
      SELECT jsonb_agg(c.name ORDER BY c.name)
      FROM "bgg"."game_categories" gc
      JOIN "bgg"."categories" c ON c.id = gc.category_id
      WHERE gc.bgg_id = g.bgg_id
    ), '[]'::jsonb),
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
$$;

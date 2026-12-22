CREATE OR REPLACE FUNCTION "bg_shortlist_api"."get_shortlist"(p_share_token text, p_device_token text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_shortlist "bg_shortlist"."shortlists";
  v_phase text;
  v_bgg_username text;
BEGIN
  SELECT * INTO v_shortlist FROM "bg_shortlist"."shortlists" WHERE share_token = p_share_token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_phase := "bg_shortlist"."shortlist_phase"(v_shortlist.status, v_shortlist.end_date);
  IF v_phase = 'draft' THEN
    RETURN jsonb_build_object('status', 'draft', 'name', v_shortlist.name);
  END IF;

  SELECT bgg_username INTO v_bgg_username FROM "bg_shortlist"."settings";

  RETURN jsonb_build_object(
    'name', v_shortlist.name,
    'start_date', v_shortlist.start_date,
    'end_date', v_shortlist.end_date,
    'location', v_shortlist.location,
    'note', v_shortlist.note,
    'status', v_phase,
    'games', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'bgg_id', g.bgg_id,
          'name', g.name,
          'year_published', g.year_published,
          'min_players', g.min_players,
          'max_players', g.max_players,
          'min_playtime_minutes', g.min_playtime_minutes,
          'max_playtime_minutes', g.max_playtime_minutes,
          'image_url', g.image_url,
          'bgg_rating', g.bgg_rating,
          'bgg_rank', g.bgg_rank,
          'weight', g.weight,
          'my_rating', mine.my_rating,
          'play_count', played.play_count,
          'last_played_on', played.last_played_on,
          'acquisition_date', mine.acquisition_date,
          'up_count', votes_of_game.up_count,
          'down_count', votes_of_game.down_count,
          'up_voters', votes_of_game.up_voters,
          'my_vote', votes_of_game.my_vote
        )
        ORDER BY g.name, g.bgg_id
      )
      FROM "bg_shortlist"."shortlist_games" sg
      JOIN "bgg"."games" g ON g.bgg_id = sg.bgg_id
      LEFT JOIN LATERAL (
        SELECT max(ci.user_rating) AS my_rating, max(ci.acquisition_date)::text AS acquisition_date
        FROM "bgg"."collection_items" ci
        WHERE ci.bgg_id = g.bgg_id AND ci.username = v_bgg_username
      ) mine ON true
      LEFT JOIN LATERAL (
        SELECT coalesce(sum(p.quantity), 0)::integer AS play_count, max(p.played_on)::text AS last_played_on
        FROM "bgg"."plays" p
        WHERE p.bgg_id = g.bgg_id AND p.username = v_bgg_username
      ) played ON true
      CROSS JOIN LATERAL (
        SELECT
          count(*) FILTER (WHERE v.vote = 1)::integer AS up_count,
          count(*) FILTER (WHERE v.vote = -1)::integer AS down_count,
          COALESCE(
            jsonb_agg(
              jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color)
              ORDER BY v.created_at, p.id
            ) FILTER (WHERE v.vote = 1),
            '[]'::jsonb
          ) AS up_voters,
          max(v.vote) FILTER (WHERE p.device_token = p_device_token) AS my_vote
        FROM "bg_shortlist"."votes" v
        JOIN "bg_shortlist"."participants" p ON p.id = v.participant_id
        WHERE p.shortlist_id = v_shortlist.id AND v.bgg_id = g.bgg_id
      ) votes_of_game
      WHERE sg.shortlist_id = v_shortlist.id AND sg.is_active
    ), '[]'::jsonb),
    'participants', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color)
        ORDER BY p.created_at, p.id
      )
      FROM "bg_shortlist"."participants" p
      WHERE p.shortlist_id = v_shortlist.id
    ), '[]'::jsonb),
    'me', (
      SELECT jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color)
      FROM "bg_shortlist"."participants" p
      WHERE p.shortlist_id = v_shortlist.id AND p.device_token = p_device_token
    )
  );
END
$$;--> statement-breakpoint
CREATE FUNCTION "bg_shortlist_api"."set_vote"(
  p_share_token text, p_device_token text, p_bgg_id integer, p_vote smallint
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_shortlist "bg_shortlist"."shortlists";
  v_participant_id uuid;
BEGIN
  IF p_vote IS NOT NULL AND p_vote NOT IN (-1, 1) THEN
    RAISE EXCEPTION 'A vote must be 1, -1 or null.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_shortlist FROM "bg_shortlist"."shortlists" WHERE share_token = p_share_token;
  IF NOT FOUND
    OR "bg_shortlist"."shortlist_phase"(v_shortlist.status, v_shortlist.end_date) <> 'open' THEN
    RETURN false;
  END IF;

  SELECT id INTO v_participant_id FROM "bg_shortlist"."participants"
  WHERE shortlist_id = v_shortlist.id AND device_token = p_device_token;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "bg_shortlist"."shortlist_games"
    WHERE shortlist_id = v_shortlist.id AND bgg_id = p_bgg_id AND is_active
  ) THEN
    RETURN false;
  END IF;

  IF p_vote IS NULL THEN
    DELETE FROM "bg_shortlist"."votes"
    WHERE participant_id = v_participant_id AND bgg_id = p_bgg_id;
  ELSE
    INSERT INTO "bg_shortlist"."votes" (participant_id, bgg_id, vote)
    VALUES (v_participant_id, p_bgg_id, p_vote)
    ON CONFLICT (participant_id, bgg_id) DO UPDATE SET vote = excluded.vote;
  END IF;
  RETURN true;
END
$$;--> statement-breakpoint
DROP FUNCTION "bg_shortlist_api"."set_interest"(text, text, integer, boolean);--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION "bg_shortlist_api"."set_vote"(text, text, integer, smallint) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "bg_shortlist_api"."set_vote"(text, text, integer, smallint) TO "anon", "authenticated";

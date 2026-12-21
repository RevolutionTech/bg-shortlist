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
          'acquisition_date', mine.acquisition_date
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
    'interests', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('participant_id', i.participant_id, 'bgg_id', i.bgg_id)
        ORDER BY i.created_at, i.participant_id, i.bgg_id
      )
      FROM "bg_shortlist"."interests" i
      JOIN "bg_shortlist"."participants" p ON p.id = i.participant_id
      JOIN "bg_shortlist"."shortlist_games" sg
        ON sg.shortlist_id = p.shortlist_id AND sg.bgg_id = i.bgg_id AND sg.is_active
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
DROP FUNCTION "bg_shortlist_api"."join_shortlist"(text, text, text);--> statement-breakpoint
CREATE FUNCTION "bg_shortlist_api"."join_shortlist"(p_share_token text, p_device_token text, p_name text, p_preferred_color text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_palette constant text[] := ARRAY[
    'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink', 'brown'
  ];
  v_name text := btrim(p_name);
  v_shortlist "bg_shortlist"."shortlists";
  v_participant "bg_shortlist"."participants";
  v_color text;
BEGIN
  IF COALESCE(char_length(v_name), 0) NOT BETWEEN 1 AND 40
    OR COALESCE(char_length(p_device_token), 0) < 32 THEN
    RETURN NULL;
  END IF;

  -- The lock makes joins on one shortlist run one after another, so two joins cannot pick
  -- the same color from the same counts.
  SELECT * INTO v_shortlist FROM "bg_shortlist"."shortlists"
  WHERE share_token = p_share_token FOR UPDATE;
  IF NOT FOUND
    OR "bg_shortlist"."shortlist_phase"(v_shortlist.status, v_shortlist.end_date) <> 'open' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_participant FROM "bg_shortlist"."participants"
  WHERE shortlist_id = v_shortlist.id AND device_token = p_device_token;
  IF NOT FOUND THEN
    IF p_preferred_color = ANY (v_palette) AND NOT EXISTS (
      SELECT 1 FROM "bg_shortlist"."participants" p
      WHERE p.shortlist_id = v_shortlist.id AND p.color = p_preferred_color
    ) THEN
      v_color := p_preferred_color;
    ELSE
    WITH unused_by_same_name AS (
      SELECT palette.color
      FROM unnest(v_palette) AS palette(color)
      WHERE NOT EXISTS (
        SELECT 1 FROM "bg_shortlist"."participants" p
        WHERE p.shortlist_id = v_shortlist.id
          AND lower(btrim(p.name)) = lower(v_name)
          AND p.color = palette.color
      )
    ),
    candidates AS (
      SELECT color FROM unused_by_same_name
      UNION ALL
      SELECT palette.color FROM unnest(v_palette) AS palette(color)
      WHERE NOT EXISTS (SELECT 1 FROM unused_by_same_name)
    )
    SELECT c.color INTO v_color
    FROM candidates c
    ORDER BY
      (SELECT count(*) FROM "bg_shortlist"."participants" p
        WHERE p.shortlist_id = v_shortlist.id AND p.color = c.color),
      random()
    LIMIT 1;
    END IF;

    INSERT INTO "bg_shortlist"."participants" (shortlist_id, name, color, device_token)
    VALUES (v_shortlist.id, v_name, v_color, p_device_token)
    RETURNING * INTO v_participant;
  END IF;

  RETURN jsonb_build_object('id', v_participant.id, 'name', v_participant.name, 'color', v_participant.color);
END
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION "bg_shortlist_api"."join_shortlist"(text, text, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "bg_shortlist_api"."join_shortlist"(text, text, text, text) TO "anon", "authenticated";

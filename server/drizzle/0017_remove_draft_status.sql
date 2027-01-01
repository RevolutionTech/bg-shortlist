-- Draft is gone: the end date alone decides the phase. An existing Draft becomes Open, or Past when
-- its end date has gone by.
DROP TRIGGER "shortlists_forbid_reopening_as_draft" ON "bg_shortlist"."shortlists";--> statement-breakpoint
DROP FUNCTION "bg_shortlist"."forbid_reopening_as_draft"();--> statement-breakpoint
DROP FUNCTION "bg_shortlist"."shortlist_phase"("bg_shortlist"."shortlist_status", date);--> statement-breakpoint
ALTER TABLE "bg_shortlist"."shortlists" DROP COLUMN "status";--> statement-breakpoint
DROP TYPE "bg_shortlist"."shortlist_status";--> statement-breakpoint
CREATE FUNCTION "bg_shortlist"."shortlist_phase"(p_end_date date)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_end_date < (now() AT TIME ZONE (SELECT s.time_zone FROM "bg_shortlist"."settings" s))::date THEN 'past'
    ELSE 'open'
  END
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION "bg_shortlist"."shortlist_phase"(date) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "bg_shortlist"."shortlist_phase"(date) TO "bg_shortlist_organizer";--> statement-breakpoint
-- The participant functions read the phase. OR REPLACE keeps their grants.
CREATE OR REPLACE FUNCTION "bg_shortlist_api"."get_shortlist"(p_share_token text, p_device_token text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_shortlist "bg_shortlist"."shortlists";
  v_bgg_username text;
BEGIN
  SELECT * INTO v_shortlist FROM "bg_shortlist"."shortlists" WHERE share_token = p_share_token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT bgg_username INTO v_bgg_username FROM "bg_shortlist"."settings";

  RETURN jsonb_build_object(
    'name', v_shortlist.name,
    'start_date', v_shortlist.start_date,
    'end_date', v_shortlist.end_date,
    'location', v_shortlist.location,
    'note', v_shortlist.note,
    'status', "bg_shortlist"."shortlist_phase"(v_shortlist.end_date),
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
CREATE OR REPLACE FUNCTION "bg_shortlist_api"."join_shortlist"(p_share_token text, p_device_token text, p_name text, p_preferred_color text DEFAULT NULL)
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
    OR "bg_shortlist"."shortlist_phase"(v_shortlist.end_date) <> 'open' THEN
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
CREATE OR REPLACE FUNCTION "bg_shortlist_api"."rename_participant"(p_share_token text, p_device_token text, p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(p_name);
  v_shortlist "bg_shortlist"."shortlists";
  v_participant "bg_shortlist"."participants";
BEGIN
  IF COALESCE(char_length(v_name), 0) NOT BETWEEN 1 AND 40 THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_shortlist FROM "bg_shortlist"."shortlists"
  WHERE share_token = p_share_token FOR UPDATE;
  IF NOT FOUND
    OR "bg_shortlist"."shortlist_phase"(v_shortlist.end_date) <> 'open' THEN
    RETURN NULL;
  END IF;

  UPDATE "bg_shortlist"."participants" SET name = v_name
  WHERE shortlist_id = v_shortlist.id AND device_token = p_device_token
  RETURNING * INTO v_participant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object('id', v_participant.id, 'name', v_participant.name, 'color', v_participant.color);
END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "bg_shortlist_api"."set_vote"(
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
    OR "bg_shortlist"."shortlist_phase"(v_shortlist.end_date) <> 'open' THEN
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
CREATE OR REPLACE FUNCTION "bg_shortlist_api"."get_game_details"(p_share_token text, p_bgg_id integer)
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
      AND sg.bgg_id = p_bgg_id AND sg.is_active
  ) THEN
    RETURN NULL;
  END IF;
  RETURN "bg_shortlist"."game_details"(p_bgg_id);
END
$$;

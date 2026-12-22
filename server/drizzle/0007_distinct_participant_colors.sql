ALTER TABLE "bg_shortlist"."participants" DROP CONSTRAINT "participants_color_in_palette";--> statement-breakpoint
UPDATE "bg_shortlist"."participants" SET color = CASE color
  WHEN 'amber' THEN 'yellow'
  WHEN 'lime' THEN 'green'
  WHEN 'teal' THEN 'cyan'
  WHEN 'indigo' THEN 'blue'
  WHEN 'violet' THEN 'purple'
END
WHERE color IN ('amber', 'lime', 'teal', 'indigo', 'violet');--> statement-breakpoint
ALTER TABLE "bg_shortlist"."participants" ADD CONSTRAINT "participants_color_in_palette" CHECK ("bg_shortlist"."participants"."color" in ('red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink', 'brown'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION "bg_shortlist_api"."join_shortlist"(p_share_token text, p_device_token text, p_name text)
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

    INSERT INTO "bg_shortlist"."participants" (shortlist_id, name, color, device_token)
    VALUES (v_shortlist.id, v_name, v_color, p_device_token)
    RETURNING * INTO v_participant;
  END IF;

  RETURN jsonb_build_object('id', v_participant.id, 'name', v_participant.name, 'color', v_participant.color);
END
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION "bg_shortlist_api"."join_shortlist"(text, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "bg_shortlist_api"."join_shortlist"(text, text, text) TO "anon", "authenticated";

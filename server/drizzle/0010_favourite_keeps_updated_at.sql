-- A star is not an edit. It must not change the times that show when a filter was edited.
CREATE OR REPLACE FUNCTION "bg_shortlist"."touch_saved_filter"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.name IS NOT DISTINCT FROM OLD.name AND NEW.definition IS NOT DISTINCT FROM OLD.definition THEN
    NEW.updated_at := OLD.updated_at;
    NEW.definition_updated_at := OLD.definition_updated_at;
    RETURN NEW;
  END IF;
  NEW.updated_at := now();
  IF NEW.definition IS DISTINCT FROM OLD.definition THEN
    NEW.definition_updated_at := now();
  ELSE
    NEW.definition_updated_at := OLD.definition_updated_at;
  END IF;
  RETURN NEW;
END
$$;

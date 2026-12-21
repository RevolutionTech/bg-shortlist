INSERT INTO "bg_shortlist"."settings" ("id") VALUES (true);--> statement-breakpoint
CREATE FUNCTION "bg_shortlist"."touch_updated_at"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "shortlists_touch_updated_at"
BEFORE UPDATE ON "bg_shortlist"."shortlists"
FOR EACH ROW EXECUTE FUNCTION "bg_shortlist"."touch_updated_at"();--> statement-breakpoint
-- A rename must not make other shortlists treat the filter as changed.
CREATE FUNCTION "bg_shortlist"."touch_saved_filter"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.definition IS DISTINCT FROM OLD.definition THEN
    NEW.definition_updated_at := now();
  ELSE
    NEW.definition_updated_at := OLD.definition_updated_at;
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "saved_filters_touch"
BEFORE UPDATE ON "bg_shortlist"."saved_filters"
FOR EACH ROW EXECUTE FUNCTION "bg_shortlist"."touch_saved_filter"();--> statement-breakpoint
-- Participants have seen an Open shortlist, so it must stay visible to them.
CREATE FUNCTION "bg_shortlist"."forbid_reopening_as_draft"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'open' AND NEW.status = 'draft' THEN
    RAISE EXCEPTION 'An open shortlist cannot go back to draft.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "shortlists_forbid_reopening_as_draft"
BEFORE UPDATE OF "status" ON "bg_shortlist"."shortlists"
FOR EACH ROW EXECUTE FUNCTION "bg_shortlist"."forbid_reopening_as_draft"();

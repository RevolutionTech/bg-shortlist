REVOKE ALL ON SCHEMA "bg_shortlist" FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA "bg_shortlist" TO "authenticated";--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "bg_shortlist" FROM PUBLIC, "anon";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "bg_shortlist" TO "authenticated";--> statement-breakpoint
CREATE SCHEMA "bg_shortlist_api";--> statement-breakpoint
REVOKE ALL ON SCHEMA "bg_shortlist_api" FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA "bg_shortlist_api" TO "anon", "authenticated";--> statement-breakpoint
-- This does not remove the global default that grants EXECUTE to PUBLIC. Each function
-- therefore also revokes EXECUTE from PUBLIC by itself.
ALTER DEFAULT PRIVILEGES IN SCHEMA "bg_shortlist_api" REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

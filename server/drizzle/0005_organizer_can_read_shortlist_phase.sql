-- The usages of a saved filter depend on the phase of each shortlist that uses it.
GRANT EXECUTE ON FUNCTION "bg_shortlist"."shortlist_phase"("bg_shortlist"."shortlist_status", date) TO "authenticated";

# 0003: Access Model

Status: accepted

## Context

Two kinds of people use the app. The organizer signs in and manages everything. Participants have no account. They only have a share link. The data lives in a Supabase project that where-to-play also uses, and where-to-play owns the `bgg` and `where_to_play` schemas.

## Decision

- **The browser talks only to the Hono server.** The browser uses supabase-js to sign in and to get an access token. It never calls the Supabase API for data.
- **The server uses one `DATABASE_URL`**, as the `postgres` user. It runs each request in a transaction that first runs `set local role`:
  - An organizer request runs as `bg_shortlist_organizer`, with the token claims in `request.jwt.claims`. Row level security applies. Helper: `asOrganizer`.
  - A participant request runs as `anon` and calls only the functions in `bg_shortlist_api`. Helper: `asAnon`.
- **The organizer role is not `authenticated`.** Every user of the shared Supabase project gets `authenticated`, also through the Supabase API. So `authenticated` has no access to the schemas of this app. `bg_shortlist_organizer` has no login, and only the database user of the server can switch to it. The role of the organizer's token is still `authenticated`. Where-to-play gives `bg_shortlist_organizer` read access on `bgg`, `where_to_play.collections` and `where_to_play.collection_games`.
- **Organizer tokens are checked on the server** with `jose`. The token must have `role = authenticated` and audience `authenticated`. Hosted Supabase publishes public keys at `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`. The local Supabase CLI signs with a shared secret (HS256) and publishes no keys, so the server uses `SUPABASE_JWT_SECRET` when it is set. Production leaves it empty.
- **One organizer account.** Where-to-play will open public sign-up in the shared Supabase project, and this app must stay safe when it is open. A valid token is not enough: the server accepts a token only when its `sub` equals `ORGANIZER_USER_ID`. Any other user gets 401 on organizer routes (see 0007).
- **`bg_shortlist` tables are not reachable by `anon`.** Every table has row level security and one policy for `bg_shortlist_organizer`. `anon` and `authenticated` have no grants.
- **Participant functions** live in `bg_shortlist_api`. They are `security definer` with an empty `search_path`, take the share token (and a device token for changes), and return null or false when the token, the device, or the shortlist state does not allow the call. They never return device tokens. Postgres grants `execute` to `public` by default, so each function revokes it.
- **Separate migration history.** Drizzle keeps its history in `bg_shortlist_migrations.__drizzle_migrations`. It never mixes with where-to-play's. `drizzle.config.ts` limits Drizzle to the `bg_shortlist` and `bg_shortlist_api` schemas.
- **No foreign key into `bgg`.** Another repository owns that schema. `shortlist_games.bgg_id` and `votes.bgg_id` are plain integers.
- **Tests use a fixture copy of the where-to-play tables** (`fixtures/schema.sql`). It is test setup, not a migration.

## Consequences

- A bug in a participant function is a bug in the public attack surface. Tests cover wrong tokens and wrong states.
- A new organizer-only table must have row level security, one policy, and a grant.
- When where-to-play changes a table that this app reads, `fixtures/schema.sql` must change too.
- The server owner role bypasses row level security. Code must never query organizer data without `asOrganizer`.

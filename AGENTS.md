# AGENTS.md

## Project Overview

Board Game Shortlist (bg-shortlist) helps one organizer pick board games for an event. The organizer builds a shortlist of games from filters. Participants open a share link, join with a name, and give a thumbs up or a thumbs down to the games.

The app has a React SPA (`client/`) and an API server (`server/`). The data is in PostgreSQL on Supabase. Locally, the Supabase CLI runs Postgres and Supabase Auth in Docker.

This repo shares one Supabase project with where-to-play. where-to-play owns the `bgg` and `where_to_play` schemas. This repo owns only `bg_shortlist` and `bg_shortlist_api`. See `docs/decisions/0003-access-model.md`.

## Repo Structure

- `client/`: React SPA (Vite).
  - `src/routes/`: file-based routes (TanStack Router). `src/routeTree.gen.ts` is generated. Do not edit it.
  - `src/components/ui/`: shadcn/ui components. Add new ones with `pnpm dlx shadcn@latest add <name>` from `client/`.
  - `src/lib/auth.ts`: organizer sign-in with supabase-js, with Google or with a password. The browser uses supabase-js for nothing else. `/sign-in` receives the redirect from Google. See `docs/decisions/0009-google-sign-in.md`.
  - `src/lib/require-organizer.ts`: the `beforeLoad` of each organizer page. It signs out an account that the server does not accept. A new organizer page must use it. The participant page must not.
  - `src/lib/api.ts`: typed API client (Hono RPC). It imports `AppType` from the server and sends the organizer's token.
  - `src/lib/queries.ts`: TanStack Query hooks for every API call of the games page.
  - `src/routes/index.tsx`: the games page. The search text, sort, filter and loaded saved filter are search params in the address. `src/games/search-params.ts` validates them.
  - `src/filters/`: pure filter logic with unit tests. `tree.ts` (tree changes by path), `summary.ts` (plain text of a filter), `chips.ts`, `criteria.ts` (labels). It imports the Zod schema from `server/src/filters/definition.ts`. Do not copy the schema.
  - `src/components/shortlists/`: the shortlists list, the shortlist page and its dialogs. `src/lib/shortlist-queries.ts` has their hooks. `src/components/app-shell.tsx` is the header with the navigation and the account menu.
  - `src/components/games/`: the games page (list, chips, sort, views, the random game dialog).
  - `src/components/game-details-dialog.tsx`: the details of one game, and the name button that opens them. The games page, the shortlist page and the participant page use both.
  - `src/components/sync-status-dialog.tsx`: the sync status dialog and the relative time text of the account menu. `src/components/bgg-attribution.tsx`: the "Powered by BGG" footer. The root route shows it on every page. The logo files `client/public/powered-by-bgg.svg` and `powered-by-bgg-reversed.svg` (for dark mode) come from boardgamegeek.com/using_the_xml_api.
  - `src/components/filter/`: the filter editor, one sheet per criterion (`criterion-forms.tsx`), the value picker, and the saved filter dialogs.
  - `src/routes/s/$shareToken.tsx`: the participant page (no sign-in, no organizer navigation). `src/components/participant/` has the page, the name form and the game cards. `src/lib/participant-queries.ts` has its hooks (they send `X-Device-Token`). `src/participant/local-participant.ts` keeps the device token, name and color in local storage. `share-search-params.ts` and `sort-games.ts` are the sort in the address and in the browser.
  - `src/test/fake-server.ts`: a fake of the server at the fetch boundary for component tests.
- `server/`: Hono API server. All routes are under `/api`.
  - `src/app.ts`: `createApp({ db, verifyAccessToken })`. It must not use Node-only APIs. Each entry point creates the clients and passes them in, so tests can control them.
  - `src/server.ts`: Node entry point. `src/vercel.ts`: Vercel entry point. `pnpm build` bundles it to `dist/vercel.js`, and the root `api/index.js` loads that bundle.
  - `src/auth/`: organizer token check (`jose`). `organizer-only.ts` is the middleware.
  - `src/db/schema.ts`: Drizzle schema for `bg_shortlist` only. Never declare `bgg` or `where_to_play` tables here.
  - `src/db/roles.ts`: `asOrganizer` and `asAnon`. Every database call for a request goes through one of them.
  - `src/db/local-setup.ts`: builds a local database from `fixtures/` and the migrations.
  - `src/filters/`: the filter engine. `definition.ts` is the Zod schema of a filter (no Node APIs, so the client can import it). `compile.ts` turns a filter into SQL. `resolve-references.ts` replaces saved filter references. `saved-filters.ts` and `routes.ts` are the `/api/filters` API.
  - `src/perf/`: data generator and speed test for `pnpm test:perf`.
  - `src/games/`: `/api/games/count`, `/api/games/search` (with the `search` text) and `/api/games/random` (one game from all results). `sorts.ts` is shared with the client. `details.ts` is `/api/games/:bggId` (description, primary publisher, categories, mechanics, player count poll). The SQL function `bg_shortlist.game_details` has the same poll rules as `src/filters/compile.ts`. Change both together.
  - `src/filter-options/`: `/api/filter-options` (values to pick from) and `/api/filter-options/available` (values that give results).
  - `src/settings/`: `/api/settings/chips`.
  - `src/sync-status/`: `/api/sync-status`. It reads `bgg.sync_runs` of where-to-play. `sync-status.ts` has the rules of success and failure.
  - `src/auth/only-organizer-user.ts`: accepts a token only when its `sub` is `organizerUserId`. `createApp` wraps the token check with it, so every organizer route gets it.
  - `src/shortlists/`: `participant-routes.ts` calls only the functions in `bg_shortlist_api`. `organizer-routes.ts` is the organizer API (`shortlist-service.ts`, `shortlist-update.ts`). Organizer routes are at `/api/shortlists` and check the token for the whole group. Participant routes are at `/api/share/:shareToken`. See `docs/decisions/0006-shortlists.md`.
  - `drizzle/`: SQL migrations. Do not edit `drizzle/meta/`. Triggers, grants and functions are custom migrations (`pnpm db:generate --custom --name <name>`).
  - `src/test/`: integration tests and their helpers. They run on the `bg_shortlist_test` database. `organizer-client.ts` builds filters and calls the API as the organizer.
- `e2e/`: Playwright tests in Chromium, Firefox and WebKit, on a phone and on a desktop. See `e2e/README.md`.
- `.github/workflows/`: `ci.yml` (checks and browser tests on every push) and `deploy.yml` (migrates and deploys to Vercel when CI passes on `main`). See `docs/deployment.md`.
- `fixtures/`: test setup. `schema.sql` copies the tables of where-to-play that this app uses. `data.sql` is small, hand-written data. Neither file is a migration. Neither runs against production.
- `supabase/config.toml`: local Supabase stack. Do not add `supabase/migrations` or `seed.sql`. Drizzle owns migrations.
- `docs/decisions/`: decision records.

## Rules

- Never connect to the production database from a script, a test, or a command.
- The server needs `ORGANIZER_USER_ID`. `createApp` takes it as `organizerUserId`. Entry points read it from the environment and fail at startup when it is missing.
- Never change the `bgg` or `where_to_play` schema from this repo. Ask the person to coordinate it with the where-to-play repo.
- When where-to-play changes a table that this app uses, update `fixtures/schema.sql`.
- A new filter criterion needs: a Zod type in `definition.ts`, SQL in `compile.ts` that is never NULL, fixture games, and a test. Never put request text in SQL. Use parameters.
- Do not add an index to a `bgg` table for the filters. `fixtures/schema.sql` has the indexes of production. Report a slow query instead.
- A new `bg_shortlist` table needs: row level security, one policy for `bg_shortlist_organizer`, and a `grant` to `bg_shortlist_organizer`. `anon` and `authenticated` get nothing, because any user of the shared Supabase project can be `authenticated`.
- A new function in `bg_shortlist_api` must be `security definer`, set `search_path = ''`, revoke `execute` from `public`, and grant it to `anon` only. A test checks this.
- The browser never talks to the database. Participants call the server, and the server calls the functions as `anon`.

## Key Commands

Run from the repo root:

```bash
pnpm install              # install dependencies
pnpm db:start             # start local Supabase (Docker)
pnpm db:setup             # (re)build the dev and E2E databases
pnpm db:setup -- --generated  # same, and add 20,000 generated games to the dev database
pnpm organizer:create-test  # create the test organizer in local Supabase
pnpm dev                  # client on :5173 and server on :3000
pnpm build                # production build
pnpm typecheck            # TypeScript check of all packages
pnpm test                 # Vitest in all packages (server tests need local Supabase)
pnpm --filter @bg-shortlist/e2e exec playwright install chromium firefox webkit  # once
pnpm test:e2e             # Playwright tests, 6 projects (see e2e/README.md)
pnpm db:setup:perf        # (re)build the speed test database (20,000 games)
pnpm test:perf            # speed test of filters (needs db:setup:perf)
pnpm lint                 # Biome check (use lint:fix to auto-fix)
pnpm db:generate          # generate a migration from changes to src/db/schema.ts
pnpm db:stop              # stop local Supabase
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="client/public/apple-touch-icon.png" />
    <img src="client/public/logo.png" alt="Board Game Shortlist logo" width="128" />
  </picture>
</p>

# Board Game Shortlist

Board Game Shortlist helps one organizer pick board games for an event. The organizer builds a shortlist from filters on a BoardGameGeek (BGG) collection. Participants open a share link, join with a name, and give a thumbs up or a thumbs down to the games.

The organizer can search the games, build filters, and save them. The organizer can also make a shortlist from a filter, open it, share the link or QR code, and see the votes. Participants open the share link to join and vote on games. The pages show the "Powered by BGG" logo, which needs the files `client/public/powered-by-bgg.svg` and `powered-by-bgg-reversed.svg` for dark mode (from boardgamegeek.com/using_the_xml_api).

## Fixture schema

`fixtures/schema.sql` copies the tables of the where-to-play repository that this app uses. It is test setup, not a migration. It never runs against production.

**When where-to-play changes a table that this app uses, update `fixtures/schema.sql`.**

## Requirements

- Node.js 26 (see `.nvmrc`)
- pnpm 12
- Docker
- Supabase CLI 2.67 (`brew install supabase/tap/supabase`)

## Getting started

```bash
pnpm install
cp server/.env.example server/.env
cp client/.env.example client/.env
pnpm db:start                # start local Supabase
pnpm db:setup                # build the dev database
pnpm organizer:create-test   # create a test organizer
pnpm dev                     # client on http://localhost:5173, server on :3000
```

`pnpm db:setup -- --generated` gives the app the size of the real data. Use it to check that the pages stay fast. The default `pnpm db:setup` loads only the small fixture data.

`pnpm organizer:create-test` creates the test organizer with the fixed ID in `ORGANIZER_USER_ID` of `server/.env.example`. The server accepts only that user (see `docs/decisions/0003-access-model.md`). If the script says that the user exists with another ID, copy that ID into `ORGANIZER_USER_ID` in `server/.env`. In production, set `ORGANIZER_USER_ID` to the ID of the organizer in Supabase Auth. The server does not start without it.

Sign in with the test email and password in `server/.env.example`. The password form shows only when `VITE_ENABLE_PASSWORD_SIGN_IN` is `true` in `client/.env`. If your `client/.env` is older than this variable, add the line from `client/.env.example`. The `.env.example` files hold the public demo keys of local Supabase. Run `supabase status` to see them again.

Local Supabase uses ports 54321 (API) and 54322 (database). Change them in `supabase/config.toml` if they clash with another program.

## Databases

Local Supabase runs one Postgres server with four databases:

| Database            | Used by                                               |
| ------------------- | ----------------------------------------------------- |
| `postgres`          | `pnpm dev`. Supabase Auth keeps its tables here.      |
| `bg_shortlist_test` | `pnpm test`. Vitest drops and creates it on each run. |
| `bg_shortlist_e2e`  | `pnpm test:e2e`.                                      |
| `bg_shortlist_perf` | `pnpm test:perf`. 20,000 generated games.             |

Setup scripts refuse to run on a host other than localhost.

## Commands

| Command                          | What it does                                        |
| -------------------------------- | --------------------------------------------------- |
| `pnpm dev`                       | Client and server with hot reload                   |
| `pnpm build`                     | Production build                                    |
| `pnpm lint` / `pnpm lint:fix`    | Biome check                                         |
| `pnpm typecheck`                 | TypeScript check                                    |
| `pnpm test`                      | Unit and integration tests (needs local Supabase)   |
| `pnpm test:e2e`                  | Browser tests in 3 browsers (see `e2e/README.md`)   |
| `pnpm db:setup:perf`             | Rebuild the speed test database (about 5 seconds)   |
| `pnpm test:perf`                 | Speed test of filters (needs `db:setup:perf`)       |
| `pnpm db:start` / `pnpm db:stop` | Start and stop local Supabase                       |
| `pnpm db:setup`                  | Rebuild the dev and E2E databases                   |
| `pnpm db:setup -- --generated`   | Same, and add 20,000 generated games to the dev one |
| `pnpm db:generate`               | Generate a migration from `server/src/db/schema.ts` |
| `pnpm db:migrate`                | Apply migrations to the database of `DATABASE_URL`  |

See `docs/deployment.md` for how to deploy. See `AGENTS.md` for the repo layout and rules, and `docs/decisions/` for the reasons behind the design.

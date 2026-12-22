# 0007: Launch Readiness

Status: accepted

## Context

Milestone 6 prepares the app for real use: a random pick, a view of the sync state, the BGG logo, a guard for the shared Supabase project, tests in three browsers, and CI for all of it.

## Decision

- **Random game on the server.** `POST /api/games/random` takes the filter and search text of `/api/games/count`. Postgres picks one match with `order by random() limit 1`, so every match has the same chance, not only the loaded page. Only the picked row gets the joins of the summary. The answer is `{ game }`, and `game` is null when nothing matches. "Pick again" is a new request. The server keeps no state.
- **Sync status.** `GET /api/sync-status` reads `bgg.sync_runs` (owned by where-to-play, read only). For each job it gives the time of the last success and the last failure (time and error text), but a failure only when it is newer than that success. A status other than `succeeded` or `running` is a failure. A `running` row counts as neither. "Last successful sync" is the latest success over all jobs. The account menu shows it, and a dot on the Account button shows a job that has a newer failure. Times use the browser's local time, in relative form with the exact time on hover and in the dialog. The app has no button to start a sync: it belongs to where-to-play.
- **BGG attribution.** BoardGameGeek requires the "Powered by BGG" logo with a link to boardgamegeek.com on public apps. The footer is in the root route, so it shows on every page, including the sign-in page and the share page. The logo file is `client/public/powered-by-bgg.svg`, taken from boardgamegeek.com/using_the_xml_api. It is about 28 px high so its text stays legible.
- **Organizer guard.** A valid token is not enough, because the Supabase project has other users. The server accepts an organizer token only when `sub` equals `ORGANIZER_USER_ID`. Any other user gets 401, the same answer as no token, so the answer does not tell whether the account exists. `createApp` takes `organizerUserId`, and the entry points fail at startup when the variable is missing. Participant routes do not use tokens. The local test organizer has a fixed ID so tests and CI know it.
- **Browser matrix.** E2E tests run in Chromium, Firefox and WebKit, each at 375×812 with touch (phone) and 1280×800 (desktop). WebKit stands in for Safari. These are desktop engines at a phone size, not real phones: Firefox does not support mobile emulation. A test may skip one project only with a comment that gives a reason outside the app.
- **CI triggers.** CI runs on every push to every branch. It has no `pull_request` trigger, because that would run each commit twice, and the repo has no pull requests from forks. A concurrency group cancels the older run of the same branch. The `e2e` job runs beside `check` and uploads the Playwright report when it fails.

## Consequences

- A new environment (preview, production) must set `ORGANIZER_USER_ID`.
- A random pick sorts one random number for each match. This is fine for the 20,000 games of the real data (see `pnpm test:perf`). A much larger data set would need another method.
- The fixture data has sync runs, with one failed job, so the E2E tests can check the warning. The development database shows that warning too.

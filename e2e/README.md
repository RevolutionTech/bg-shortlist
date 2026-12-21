# E2E tests

These tests drive the app in a browser. They need the local Supabase stack (`pnpm db:start`) and the Playwright browsers.

```bash
pnpm --filter @bg-shortlist/e2e exec playwright install chromium firefox webkit   # once
pnpm test:e2e
```

Playwright sets up the `bg_shortlist_e2e` database and the test organizer before the tests. It starts its own server and client on ports 3100 and 5273. The server accepts only the user in `ORGANIZER_USER_ID`. The tests read the ID from the shell variable, then from `server/.env`, then use the ID that `pnpm organizer:create-test` creates (the value in `server/.env.example`). If your local test organizer has another ID, set `ORGANIZER_USER_ID` in `server/.env`.

## Projects

Each test runs in 6 projects: 3 engines at 2 sizes.

| Project                              | Engine            | Size                         |
| ------------------------------------ | ----------------- | ---------------------------- |
| `chromium-phone`, `chromium-desktop` | Chromium (Chrome) | 375×812 with touch, 1280×800 |
| `firefox-phone`, `firefox-desktop`   | Firefox           | 375×812 with touch, 1280×800 |
| `webkit-phone`, `webkit-desktop`     | WebKit (Safari)   | 375×812 with touch, 1280×800 |

Run one project with `pnpm test:e2e --project=webkit-phone`. A test that only fits the phone layout skips itself when the project name does not end in `-phone`.

## Rules

- Wait for a state of the page (`expect(...)`, `expect.poll`), never for a fixed time.
- The data of `fixtures/data.sql` is the same in every run. A test that changes organizer data starts with `resetOrganizerData`.
- The "Powered by BGG" logo file is not in the repo yet. Tests check the link and the `img` element, not the picture.

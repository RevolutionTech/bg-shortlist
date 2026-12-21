# E2E tests

These tests drive the app in a browser. They need the local Supabase stack (`pnpm db:start`) and Chromium.

```bash
pnpm --filter @bg-shortlist/e2e exec playwright install chromium   # once
pnpm test:e2e
```

Playwright sets up the `bg_shortlist_e2e` database before the tests. It starts its own server and client on ports 3100 and 5273.

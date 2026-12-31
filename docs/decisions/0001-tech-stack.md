# 0001: Tech Stack

Status: accepted

## Context

Board Game Shortlist is a hobby app for one organizer and a small group of participants. It must fit within free hosting tiers. It reads game data that where-to-play already collects, in the same Supabase project.

## Decision

The stack is the same as where-to-play, so one set of habits and tools covers both apps.

- **TypeScript everywhere, in one pnpm workspace** (`client`, `server`, `e2e`).
- **React, Vite, TanStack Router and Query, Tailwind CSS, shadcn/ui** for the client.
- **Hono** for the server. Its typed RPC client shares API types with the client. `createApp` uses only web-standard APIs, so the same app runs on Node and on Vercel.
- **Drizzle ORM and postgres.js** with `prepare: false`, because Supabase's transaction pooler has no named prepared statements.
- **PostgreSQL on Supabase.** Supabase Auth signs in the one organizer. Other people can have accounts in the shared project (see 0003).
- **`jose`** checks organizer tokens on the server. **`@supabase/supabase-js`** is in the client for sign-in only.
- **Vitest and Playwright** for tests. **Biome** for lint and format.
- **Local Supabase** (Supabase CLI and Docker) replaces a plain Postgres container. It gives local tests the same roles (`anon`, `authenticated`) and the same Auth service as production.

## Consequences

- Local development needs Docker and the Supabase CLI.
- The local Supabase CLI signs tokens with a shared secret and publishes no signing keys. The server supports both modes. See [0003](0003-access-model.md).

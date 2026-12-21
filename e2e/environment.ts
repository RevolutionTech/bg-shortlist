// Ports differ from `pnpm dev` (5173 and 3000), so the tests never reach a dev server that
// reads the dev database.
export const clientPort = 5273;
export const serverPort = 3100;

export const e2eDatabaseUrl =
  process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/bg_shortlist_e2e";

// The test organizer. `pnpm organizer:create-test` creates it in local Supabase.
export const organizerEmail = process.env.TEST_ORGANIZER_EMAIL ?? "organizer@example.test";
export const organizerPassword = process.env.TEST_ORGANIZER_PASSWORD ?? "test-organizer-password";

// Local Supabase Auth, and its public demo key. Tests use them to get a token for the API, so
// they can clean up saved filters.
export const supabaseUrl = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
export const supabasePublishableKey =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";

// The ID of the test organizer. The server accepts tokens only from this user. If the local
// Supabase already has a test organizer with another ID, run `ORGANIZER_USER_ID=<that ID> pnpm test:e2e`.
export const organizerUserId =
  process.env.ORGANIZER_USER_ID ?? "a0a0a0a0-0000-4000-8000-000000000001";

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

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

// The ID of the test organizer. The server accepts tokens only from this user. The order is:
// the shell variable, then `ORGANIZER_USER_ID` in server/.env (the file that `pnpm dev` reads),
// then the fixed ID in server/.env.example, which `pnpm organizer:create-test` creates.
// Only this one key is read from server/.env, so its other values never reach the tests.
function readOrganizerUserId(): string {
  if (process.env.ORGANIZER_USER_ID) return process.env.ORGANIZER_USER_ID;
  const serverEnvPath = resolve(import.meta.dirname, "../server/.env");
  if (existsSync(serverEnvPath)) {
    const fromFile = parseEnv(readFileSync(serverEnvPath, "utf8")).ORGANIZER_USER_ID;
    if (fromFile) return fromFile;
  }
  return "a0a0a0a0-0000-4000-8000-000000000001";
}

export const organizerUserId = readOrganizerUserId();

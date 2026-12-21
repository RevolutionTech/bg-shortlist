// Ports differ from `pnpm dev` (5173 and 3000), so the tests never reach a dev server that
// reads the dev database.
export const clientPort = 5273;
export const serverPort = 3100;

export const e2eDatabaseUrl =
  process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/bg_shortlist_e2e";

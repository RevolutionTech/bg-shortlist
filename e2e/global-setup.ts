import { execFileSync } from "node:child_process";
import { e2eDatabaseUrl, organizerUserId } from "./environment";

export default function prepareE2eDatabase() {
  execFileSync("pnpm", ["--filter", "@bg-shortlist/server", "db:setup"], {
    // db:setup sets up DATABASE_URL, and also E2E_DATABASE_URL when it is set. Point both at
    // the E2E database, so the tests never touch the development database.
    env: { ...process.env, DATABASE_URL: e2eDatabaseUrl, E2E_DATABASE_URL: "" },
    stdio: "inherit",
  });
  // Sign-in needs the organizer in local Supabase Auth. The script does nothing when it exists.
  execFileSync("pnpm", ["--filter", "@bg-shortlist/server", "organizer:create-test"], {
    env: { ...process.env, ORGANIZER_USER_ID: organizerUserId },
    stdio: "inherit",
  });
}

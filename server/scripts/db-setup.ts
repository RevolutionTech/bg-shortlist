import postgres from "postgres";
import { setUpLocalDatabase } from "../src/db/local-setup";
import { generatePerfData } from "../src/perf/generate-perf-data";

// Re-runnable. Sets up the development database, and the E2E database when E2E_DATABASE_URL
// is set. The test database is set up by Vitest.
//
// With --generated, the development database also gets 20,000 generated games, so the app
// has the size of the real data. The E2E database never gets them.
const withGeneratedGames = process.argv.includes("--generated");

const developmentUrl = process.env.DATABASE_URL;
if (!developmentUrl) {
  throw new Error("DATABASE_URL is not set. Copy server/.env.example to server/.env.");
}

await setUpLocalDatabase(developmentUrl, { recreate: false });
if (withGeneratedGames) {
  const sql = postgres(developmentUrl, { max: 1, onnotice: () => {} });
  try {
    await generatePerfData(sql);
    await sql.unsafe("analyze");
  } finally {
    await sql.end();
  }
}
console.log(
  withGeneratedGames
    ? "Development database is ready, with 20,000 generated games."
    : "Development database is ready.",
);

const e2eUrl = process.env.E2E_DATABASE_URL;
if (e2eUrl) {
  await setUpLocalDatabase(e2eUrl, { recreate: true });
  console.log("E2E database is ready.");
}

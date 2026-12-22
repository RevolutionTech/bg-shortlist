import postgres from "postgres";
import { assertLocalDatabaseUrl, setUpLocalDatabase } from "../src/db/local-setup";
import { generatePerfData } from "../src/perf/generate-perf-data";

// Builds the database for the speed test (`pnpm test:perf`). Re-runnable. It drops the database.
const perfUrl = process.env.PERF_DATABASE_URL;
if (!perfUrl) {
  throw new Error("PERF_DATABASE_URL is not set. Copy server/.env.example to server/.env.");
}
assertLocalDatabaseUrl(perfUrl);

const startedAt = Date.now();
await setUpLocalDatabase(perfUrl, { recreate: true });
const sql = postgres(perfUrl, { max: 1, onnotice: () => {} });
try {
  await generatePerfData(sql);
  // Fresh statistics give the planner the same view that autovacuum gives a real database.
  await sql.unsafe("analyze");
} finally {
  await sql.end();
}
console.log(`Performance database is ready (${Math.round((Date.now() - startedAt) / 1000)} s).`);

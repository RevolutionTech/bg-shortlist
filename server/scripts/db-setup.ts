import { setUpLocalDatabase } from "../src/db/local-setup";

// Re-runnable. Sets up the development database, and the E2E database when E2E_DATABASE_URL
// is set. The test database is set up by Vitest.
const developmentUrl = process.env.DATABASE_URL;
if (!developmentUrl) {
  throw new Error("DATABASE_URL is not set. Copy server/.env.example to server/.env.");
}

await setUpLocalDatabase(developmentUrl, { recreate: false });
console.log("Development database is ready.");

const e2eUrl = process.env.E2E_DATABASE_URL;
if (e2eUrl) {
  await setUpLocalDatabase(e2eUrl, { recreate: true });
  console.log("E2E database is ready.");
}

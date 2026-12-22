import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

if (existsSync(".env")) process.loadEnvFile(".env");

// The speed test needs the database from `pnpm db:setup:perf`. `pnpm test` does not run it.
export default defineConfig({
  test: {
    include: ["src/perf/**/*.perf.ts"],
    testTimeout: 60_000,
    // The timings and the query plan are the output of this test.
    silent: false,
  },
});

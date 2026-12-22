import { defineConfig, devices } from "@playwright/test";
import { clientPort, e2eDatabaseUrl, serverPort } from "./environment";

const isCi = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./global-setup.ts",
  // The tests share one server and one database, and saved filter names are unique.
  workers: 1,
  forbidOnly: isCi,
  retries: isCi ? 2 : 0,
  reporter: isCi ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${clientPort}`,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "phone",
      use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 }, hasTouch: true },
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: [
    {
      command: "pnpm --filter @bg-shortlist/server start",
      url: `http://localhost:${serverPort}/api/health`,
      env: { DATABASE_URL: e2eDatabaseUrl, SERVER_PORT: String(serverPort) },
      reuseExistingServer: false,
    },
    {
      // Vite refuses a second dev server for the same project, unless it is told to allow it.
      // A person can have `pnpm dev` running while the tests run.
      command: `pnpm --filter @bg-shortlist/client exec vite --port ${clientPort} --bypass-lock`,
      url: `http://localhost:${clientPort}`,
      env: { API_PROXY_TARGET: `http://localhost:${serverPort}` },
      reuseExistingServer: false,
    },
  ],
});

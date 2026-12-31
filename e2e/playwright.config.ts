import { defineConfig, devices } from "@playwright/test";
import { clientPort, e2eDatabaseUrl, organizerUserId, serverPort } from "./environment";

const isCi = Boolean(process.env.CI);
const phone = { viewport: { width: 375, height: 812 }, hasTouch: true };
const desktop = { viewport: { width: 1280, height: 800 } };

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
  // NFR-7: current Safari (WebKit), Chrome (Chromium) and Firefox, on a phone and on a desktop.
  // The phone projects only set the size and touch. Firefox does not support mobile emulation.
  projects: [
    { name: "chromium-phone", use: { ...devices["Desktop Chrome"], ...phone } },
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], ...desktop } },
    { name: "firefox-phone", use: { ...devices["Desktop Firefox"], ...phone } },
    { name: "firefox-desktop", use: { ...devices["Desktop Firefox"], ...desktop } },
    { name: "webkit-phone", use: { ...devices["Desktop Safari"], ...phone } },
    { name: "webkit-desktop", use: { ...devices["Desktop Safari"], ...desktop } },
  ],
  webServer: [
    {
      command: "pnpm --filter @bg-shortlist/server start",
      url: `http://localhost:${serverPort}/api/health`,
      env: {
        DATABASE_URL: e2eDatabaseUrl,
        SERVER_PORT: String(serverPort),
        ORGANIZER_USER_ID: organizerUserId,
      },
      reuseExistingServer: false,
    },
    {
      // Vite refuses a second dev server for the same project, unless it is told to allow it.
      // A person can have `pnpm dev` running while the tests run.
      command: `pnpm --filter @bg-shortlist/client exec vite --port ${clientPort} --bypass-lock`,
      url: `http://localhost:${clientPort}`,
      env: {
        API_PROXY_TARGET: `http://localhost:${serverPort}`,
        // Local Supabase has no Google sign-in, so the tests sign in with the password form.
        VITE_ENABLE_PASSWORD_SIGN_IN: "true",
      },
      reuseExistingServer: false,
    },
  ],
});

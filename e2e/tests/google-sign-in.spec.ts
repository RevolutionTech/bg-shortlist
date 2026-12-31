import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import {
  organizerEmail,
  organizerPassword,
  supabasePublishableKey,
  supabaseUrl,
} from "../environment";
import { signIn } from "./helpers";

// Local Supabase has no Google sign-in. These tests answer for Supabase at the two steps of it:
// the address that leads to Google, and the exchange of the code for a session.

const NO_ACCESS = "This account does not have access to BG Shortlist.";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "POST, OPTIONS",
};

async function organizerSession(request: APIRequestContext) {
  const response = await request.post(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    headers: { apikey: supabasePublishableKey },
    data: { email: organizerEmail, password: organizerPassword },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as Record<string, unknown>;
}

/** Google sends the person back at once, and Supabase answers the code with `session`. */
async function fakeGoogle(page: Page, session: Record<string, unknown>) {
  const authorizeRequests: URL[] = [];
  await page.route("**/auth/v1/authorize**", async (route) => {
    const url = new URL(route.request().url());
    authorizeRequests.push(url);
    const back = `${url.searchParams.get("redirect_to")}?code=test-code`;
    // A page that moves on, because WebKit cannot answer a request with a redirect.
    await route.fulfill({
      contentType: "text/html",
      body: `<script>location.replace(${JSON.stringify(back)})</script>`,
    });
  });
  await page.route("**/auth/v1/token?grant_type=pkce", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    await route.fulfill({ headers: corsHeaders, json: session });
  });
  return authorizeRequests;
}

const storedSessionKeys = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.endsWith("-auth-token")));

test("the organizer signs in with Google and stays signed in", async ({
  page,
  request,
  baseURL,
}) => {
  const authorizeRequests = await fakeGoogle(page, await organizerSession(request));
  await page.goto("/sign-in");

  await page.getByRole("button", { name: "Sign in with Google" }).click();

  await expect(page.getByRole("heading", { name: "BG Shortlist" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Number of games" })).toHaveText(/^\d+ games?$/);
  expect(page.url()).not.toContain("code=");
  const parameters = authorizeRequests[0]?.searchParams;
  expect(parameters?.get("provider")).toBe("google");
  expect(parameters?.get("redirect_to")).toBe(`${baseURL}/sign-in`);
  expect(parameters?.get("code_challenge")).toBeTruthy();
  expect(parameters?.get("prompt")).toBe("select_account");

  await page.reload();
  await expect(page.getByRole("heading", { name: "BG Shortlist" })).toBeVisible();
});

test("a Google account that is not the organizer is signed out with a message", async ({
  page,
  request,
}) => {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  // A token that the server does not accept, as for any user but the organizer.
  const foreignToken = [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({ sub: "b0b0b0b0-0000-4000-8000-000000000002", exp: expiresAt }),
    encode("not a signature"),
  ].join(".");
  await fakeGoogle(page, {
    ...(await organizerSession(request)),
    access_token: foreignToken,
    refresh_token: "foreign-refresh-token",
    expires_at: expiresAt,
  });
  await page.goto("/sign-in");

  await page.getByRole("button", { name: "Sign in with Google" }).click();

  await expect(page.getByRole("alert")).toHaveText(NO_ACCESS);
  await expect(page).toHaveURL(/\/sign-in\?problem=no_access$/);
  expect(await storedSessionKeys(page)).toEqual([]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a code that Supabase does not accept shows that the sign-in did not finish", async ({
  page,
  request,
}) => {
  await fakeGoogle(page, await organizerSession(request));
  // The route that was added last answers first.
  await page.route("**/auth/v1/token?grant_type=pkce", async (route) => {
    await route.fulfill({
      status: route.request().method() === "OPTIONS" ? 204 : 400,
      headers: corsHeaders,
      body: route.request().method() === "OPTIONS" ? "" : '{"error_code":"bad_code_verifier"}',
    });
  });
  await page.goto("/sign-in");

  await page.getByRole("button", { name: "Sign in with Google" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "Sign in with Google did not finish. Try again.",
  );
  await expect(page).toHaveURL(/\/sign-in\?problem=sign_in_failed$/);
});

test("a redirect with an error shows a fixed message and removes the text", async ({ page }) => {
  const error = "error=access_denied&error_code=signup_disabled";

  await page.goto(`/sign-in?${error}&error_description=Attacker+text#${error}`);

  await expect(page.getByRole("alert")).toHaveText(NO_ACCESS);
  await expect(page).toHaveURL(/\/sign-in\?problem=no_access$/);
  await expect(page.getByText("Attacker text")).toHaveCount(0);
});

test("sign-out ends only the session of this browser", async ({ page }) => {
  await signIn(page);
  const logout = page.waitForRequest(
    (request) => request.url().includes("/auth/v1/logout") && request.method() === "POST",
  );

  await page.getByRole("button", { name: /^Account/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();

  expect(new URL((await logout).url()).searchParams.get("scope")).toBe("local");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

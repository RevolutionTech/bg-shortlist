import { type APIRequestContext, expect, type Page } from "@playwright/test";
import {
  organizerEmail,
  organizerPassword,
  serverPort,
  supabasePublishableKey,
  supabaseUrl,
} from "../environment";

const api = `http://localhost:${serverPort}/api`;

async function organizerToken(request: APIRequestContext) {
  const response = await request.post(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    headers: { apikey: supabasePublishableKey },
    data: { email: organizerEmail, password: organizerPassword },
  });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { access_token: string }).access_token;
}

/**
 * Deletes every saved filter and puts the chips back to the default, so a test does not depend
 * on the tests before it. A filter that another one uses cannot be deleted, so the loop
 * repeats until the filters that use others are gone.
 */
export async function resetOrganizerData(request: APIRequestContext) {
  const headers = { Authorization: `Bearer ${await organizerToken(request)}` };
  for (let round = 0; round < 10; round += 1) {
    const { filters } = (await (await request.get(`${api}/filters`, { headers })).json()) as {
      filters: { id: string }[];
    };
    if (filters.length === 0) break;
    for (const filter of filters) await request.delete(`${api}/filters/${filter.id}`, { headers });
  }
  await request.put(`${api}/settings/chips`, {
    headers,
    data: { criteria: ["collectionStatus", "recommendedPlayerCount", "playingTime"] },
  });
}

export async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email").fill(organizerEmail);
  await page.getByLabel("Password").fill(organizerPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Board Game Shortlist" })).toBeVisible();
}

/** The number in the count line, such as 12 in "12 games". */
export async function readGameCount(page: Page) {
  const status = page.getByRole("status", { name: "Number of games" });
  await expect(status).toHaveText(/^\d+ games?$/);
  return Number.parseInt((await status.textContent()) ?? "", 10);
}

export async function openFilterEditor(page: Page) {
  await page.getByRole("button", { name: /^Filter/ }).click();
  const editor = page.getByRole("dialog", { name: "Filter" });
  await expect(editor).toBeVisible();
  return editor;
}

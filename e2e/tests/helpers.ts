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

export type ApiClient = {
  headers: { Authorization: string };
  request: APIRequestContext;
};

export async function organizerApi(request: APIRequestContext): Promise<ApiClient> {
  return { request, headers: { Authorization: `Bearer ${await organizerToken(request)}` } };
}

export async function createSavedFilterViaApi(
  { request, headers }: ApiClient,
  name: string,
  definition: unknown,
) {
  const response = await request.post(`${api}/filters`, { headers, data: { name, definition } });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

export async function changeSavedFilterViaApi(
  { request, headers }: ApiClient,
  id: string,
  definition: unknown,
) {
  const response = await request.patch(`${api}/filters/${id}`, { headers, data: { definition } });
  expect(response.status()).toBe(200);
}

export async function createShortlistViaApi(
  { request, headers }: ApiClient,
  name: string,
  source: unknown,
) {
  const response = await request.post(`${api}/shortlists`, {
    headers,
    data: { name, startDate: "2999-05-01", endDate: "2999-05-02", source },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; shareToken: string };
}

export async function addGameViaApi({ request, headers }: ApiClient, id: string, bggId: number) {
  const response = await request.post(`${api}/shortlists/${id}/games`, {
    headers,
    data: { bggId },
  });
  expect(response.status()).toBe(201);
}

/** Moves the dates of an Open shortlist into the past, so it is Past. */
export async function makePastViaApi({ request, headers }: ApiClient, id: string) {
  const response = await request.patch(`${api}/shortlists/${id}`, {
    headers,
    data: { startDate: "2000-01-01", endDate: "2000-01-02" },
  });
  expect(response.status()).toBe(204);
}

export async function openShortlistViaApi({ request, headers }: ApiClient, id: string) {
  expect((await request.post(`${api}/shortlists/${id}/open`, { headers })).status()).toBe(204);
}

/**
 * A participant joins through the public routes, as the share page will, and gives a thumbs up
 * to some games and a thumbs down to others.
 */
export async function joinViaApi(
  request: APIRequestContext,
  shareToken: string,
  name: string,
  thumbsUp: number[],
  thumbsDown: number[] = [],
) {
  const deviceToken = `${name.replaceAll(/\W/g, "")}${"x".repeat(40)}`.slice(0, 64);
  const headers = { "X-Device-Token": deviceToken };
  const joined = await request.post(`${api}/share/${shareToken}/participant`, {
    headers,
    data: { name },
  });
  expect(joined.status()).toBe(200);
  const votes = [
    ...thumbsUp.map((bggId) => ({ bggId, vote: 1 })),
    ...thumbsDown.map((bggId) => ({ bggId, vote: -1 })),
  ];
  for (const { bggId, vote } of votes) {
    const voted = await request.put(`${api}/share/${shareToken}/games/${bggId}/vote`, {
      headers,
      data: { vote },
    });
    expect(voted.status()).toBe(200);
  }
}

export const yearFilter = (year: number) => ({
  version: 1,
  root: {
    kind: "group",
    operator: "and",
    not: false,
    children: [
      {
        kind: "criterion",
        not: false,
        criterion: "yearPublished",
        match: { type: "equals", year },
      },
    ],
  },
});

/**
 * Deletes every shortlist and saved filter and puts the chips back to the default, so a test does not depend
 * on the tests before it. A filter that another one uses cannot be deleted, so the loop
 * repeats until the filters that use others are gone.
 */
export async function resetOrganizerData(request: APIRequestContext) {
  const headers = { Authorization: `Bearer ${await organizerToken(request)}` };
  // A shortlist blocks the delete of its saved filter, so the shortlists go first.
  const { shortlists } = (await (await request.get(`${api}/shortlists`, { headers })).json()) as {
    shortlists: { id: string }[];
  };
  for (const shortlist of shortlists) {
    await request.delete(`${api}/shortlists/${shortlist.id}`, { headers });
  }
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
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "BG Shortlist" })).toBeVisible();
}

/** The number in the count line, such as 12 in "12 games". */
export async function readGameCount(page: Page) {
  const status = page.getByRole("status", { name: "Number of games" });
  // While the count of a new filter loads, the page shows the old count and marks it busy.
  await expect(status).not.toHaveAttribute("aria-busy", "true");
  await expect(status).toHaveText(/^\d+ games?$/);
  return Number.parseInt((await status.textContent()) ?? "", 10);
}

export async function openFilterEditor(page: Page) {
  await page.getByRole("button", { name: /^Filter/ }).click();
  const editor = page.getByRole("dialog", { name: "Filter" });
  await expect(editor).toBeVisible();
  return editor;
}

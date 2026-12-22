import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createOrganizerClient,
  criterion,
  filterOf,
  type OrganizerClient,
} from "./organizer-client";
import { createTestContext, OTHER_USER_ID, type TestContext } from "./test-context";

let context: TestContext;
let organizer: OrganizerClient;

beforeAll(async () => {
  context = await createTestContext();
  organizer = createOrganizerClient(context);
});
afterAll(async () => {
  await context.close();
});

type RandomBody = { game: { bggId: number; name: string; yearPublished: number | null } | null };

const yearsFrom2017To2019 = filterOf(
  criterion({ criterion: "yearPublished", match: { type: "between", from: 2017, to: 2019 } }),
);

describe("POST /api/games/random", () => {
  it("picks only games that match the filter, and any of them can come up", async () => {
    const searchResponse = await organizer.post("/api/games/search", {
      filter: yearsFrom2017To2019,
      limit: 200,
    });
    const { games: matching } = await organizer.readJson<{ games: { bggId: number }[] }>(
      searchResponse,
    );
    expect(matching.length).toBeGreaterThanOrEqual(2);
    const matchingIds = new Set(matching.map((game) => game.bggId));

    const picked = new Set<number>();
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const response = await organizer.post("/api/games/random", { filter: yearsFrom2017To2019 });
      expect(response.status).toBe(200);
      const { game } = await organizer.readJson<RandomBody>(response);
      expect(matchingIds.has(game?.bggId as number)).toBe(true);
      picked.add(game?.bggId as number);
    }
    expect(picked).toEqual(matchingIds);
  });

  it("returns the fields of a search row", async () => {
    const response = await organizer.post("/api/games/random", { search: "wingspan" });
    const { game } = await organizer.readJson<RandomBody>(response);
    expect(game).toMatchObject({
      bggId: 266192,
      name: "Wingspan",
      yearPublished: 2019,
      minPlayers: 1,
      maxPlayers: 5,
      minPlaytimeMinutes: 40,
      maxPlaytimeMinutes: 70,
    });
  });

  it("respects the search text together with the filter", async () => {
    const response = await organizer.post("/api/games/random", {
      filter: yearsFrom2017To2019,
      search: "azul",
    });
    const { game } = await organizer.readJson<RandomBody>(response);
    expect(game?.name).toBe("Azul");
  });

  it("answers game null when nothing matches", async () => {
    const response = await organizer.post("/api/games/random", { search: "zzzz" });
    expect(response.status).toBe(200);
    expect(await organizer.readJson<RandomBody>(response)).toEqual({ game: null });
  });

  it("refuses a filter that is not valid", async () => {
    const response = await organizer.post("/api/games/random", { filter: { version: 2 } });
    expect(response.status).toBe(400);
  });

  it("answers 401 without a token", async () => {
    const response = await context.request("/api/games/random", { method: "POST", body: {} });
    expect(response.status).toBe(401);
  });

  it("answers 401 for another user of the Supabase project", async () => {
    const token = await context.signToken({}, { subject: OTHER_USER_ID });
    const response = await context.app.request("/api/games/random", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(401);
  });
});

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { GameDetails } from "../games/details";
import { createOrganizerClient, type OrganizerClient } from "./organizer-client";
import { AZUL, CATAN, createTestContext, LONG_PAST_DATE, type TestContext } from "./test-context";

const THREE_MECHANICS = 900301;
const THREE_CATEGORIES = 900311;
const NO_PUBLISHER = 900315;
const PLAIN_AND_PLUS_ROW = 900606;
const TOO_FEW_VOTES = 900602;

let context: TestContext;
let organizer: OrganizerClient;

beforeAll(async () => {
  context = await createTestContext();
  organizer = createOrganizerClient(context);
});
afterAll(async () => {
  await context.db.execute(sql`update bgg.games set description = null where bgg_id = ${CATAN}`);
  await context.clearShortlistData();
  await context.close();
});
beforeEach(async () => {
  await context.clearShortlistData();
  await context.db.execute(
    sql`update bgg.games set description = 'Trade and build.' where bgg_id = ${CATAN}`,
  );
});

async function detailsOf(bggId: number) {
  const response = await organizer.get(`/api/games/${bggId}`);
  expect(response.status).toBe(200);
  return organizer.readJson<GameDetails>(response);
}

describe("GET /api/games/:bggId", () => {
  it("returns the description, and empty lists for a game with no other data", async () => {
    expect(await detailsOf(CATAN)).toEqual({
      bggId: CATAN,
      description: "Trade and build.",
      primaryPublisher: null,
      categories: [],
      mechanics: [],
      playerCounts: [],
    });
  });

  it("returns the mechanics by name", async () => {
    expect((await detailsOf(THREE_MECHANICS)).mechanics).toEqual([
      "Test Mechanic Cards",
      "Test Mechanic Dice",
      "Test Mechanic Workers",
    ]);
  });

  it("returns the categories by name, and the name of the publisher", async () => {
    const details = await detailsOf(THREE_CATEGORIES);
    expect(details.categories).toEqual([
      "Test Category Animals",
      "Test Category Cards",
      "Test Category Dice",
    ]);
    expect(details.primaryPublisher).toBe("Test Publisher Zulu");
  });

  it("returns a null publisher for a game without one", async () => {
    expect((await detailsOf(NO_PUBLISHER)).primaryPublisher).toBeNull();
  });

  it("rates each player count of the poll", async () => {
    expect((await detailsOf(PLAIN_AND_PLUS_ROW)).playerCounts).toEqual([
      { players: 4, isPlus: true, isBest: true, isRecommended: true },
      { players: 5, isPlus: false, isBest: false, isRecommended: false },
    ]);
  });

  it.each([
    ["a tie for best", 900603, { isBest: false, isRecommended: true }],
    ["exactly 15% not recommended", 900604, { isBest: true, isRecommended: false }],
    ["just under 15% not recommended", 900605, { isBest: true, isRecommended: true }],
  ])("uses the rules of the filter for %s", async (_case, bggId, expected) => {
    expect((await detailsOf(bggId)).playerCounts).toEqual([
      { players: 3, isPlus: false, ...expected },
    ]);
  });

  it("leaves out a player count with too few votes", async () => {
    expect((await detailsOf(TOO_FEW_VOTES)).playerCounts).toEqual([]);
  });

  it.each(["1", "0", "abc"])("answers 404 for the game ID %s", async (bggId) => {
    expect((await organizer.get(`/api/games/${bggId}`)).status).toBe(404);
  });

  it("answers 401 without a token", async () => {
    expect((await context.request(`/api/games/${CATAN}`)).status).toBe(401);
  });
});

describe("GET /api/share/:shareToken/games/:bggId", () => {
  it.each([
    ["an Open", {}],
    ["a Past", { endDate: LONG_PAST_DATE }],
  ])("returns the details of a game of %s shortlist", async (_phase, seed) => {
    const { shareToken } = await context.seedShortlist({ ...seed, games: [{ bggId: CATAN }] });

    const response = await context.request(`/api/share/${shareToken}/games/${CATAN}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(await detailsOf(CATAN));
  });

  it("returns the categories and the publisher to a participant", async () => {
    const { shareToken } = await context.seedShortlist({ games: [{ bggId: THREE_CATEGORIES }] });

    const response = await context.request(`/api/share/${shareToken}/games/${THREE_CATEGORIES}`);

    expect(await response.json()).toMatchObject({
      primaryPublisher: "Test Publisher Zulu",
      categories: ["Test Category Animals", "Test Category Cards", "Test Category Dice"],
    });
  });

  it("answers 404 for a game that is not in the shortlist or that was removed", async () => {
    const { shareToken } = await context.seedShortlist({
      games: [{ bggId: CATAN, isActive: false }],
    });

    for (const bggId of [CATAN, AZUL]) {
      const response = await context.request(`/api/share/${shareToken}/games/${bggId}`);
      expect(response.status).toBe(404);
    }
  });

  it("answers 404 for a Draft shortlist and for an unknown share token", async () => {
    const { shareToken } = await context.seedShortlist({ status: "draft" });

    for (const token of [shareToken, "doesnotexist"]) {
      const response = await context.request(`/api/share/${token}/games/${CATAN}`);
      expect(response.status).toBe(404);
    }
  });
});

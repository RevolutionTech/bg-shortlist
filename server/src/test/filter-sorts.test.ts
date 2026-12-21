import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createOrganizerClient,
  criterion,
  filterOf,
  type OrganizerClient,
} from "./organizer-client";
import { createTestContext, type TestContext } from "./test-context";

type SearchedGame = {
  bggId: number;
  name: string;
  type: string | null;
  yearPublished: number | null;
  imageUrl: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytimeMinutes: number | null;
  maxPlaytimeMinutes: number | null;
  bggRating: number | null;
  bggRank: number | null;
  weight: number | null;
  myRating: number | null;
  playCount: number;
  lastPlayedOn: string | null;
  acquisitionDate: string | null;
};
type SearchResult = { total: number; games: SearchedGame[] };

let context: TestContext;
let organizer: OrganizerClient;

beforeAll(async () => {
  context = await createTestContext();
  organizer = createOrganizerClient(context);
});
afterAll(async () => {
  await context.close();
});

// The six games of the collection "Sort Test Shelf" (9004):
//                year rank rating weight  time(max) my   acquired    plays last play
//   900501 Alpha   2001  10  8.0   3.0    60        9    2020-01-01   3   2023-03-03
//   900502 Bravo   2002  20  7.0   2.0    30        5    2021-01-01   1   2022-02-02
//   900503 Charlie none  none none none  none      none none         0   none
//   900504 Delta   2002  20  7.0   2.0    30        5    2021-01-01   1   2022-02-02
//   900505 Echo    1999   5  9.0   4.0    180       10   2019-09-09   10  2024-04-04
//   900506 Foxtrot 2005  30  6.0   1.5    45        none none         0   none
// Bravo and Delta tie on every column, so their order comes from the name.
const sortShelf = filterOf(
  criterion({ criterion: "collection", match: { type: "isInAnyOf", values: [9004] } }),
);

async function search(body: Record<string, unknown>) {
  const response = await organizer.post("/api/games/search", { filter: sortShelf, ...body });
  expect(response.status).toBe(200);
  return organizer.readJson<SearchResult>(response);
}

const idsOf = (result: SearchResult) => result.games.map((game) => game.bggId);

describe("sort order", () => {
  it.each([
    ["name", [1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 1]],
    ["year", [5, 1, 2, 4, 6, 3], [6, 2, 4, 1, 5, 3]],
    ["bggRank", [5, 1, 2, 4, 6, 3], [6, 2, 4, 1, 5, 3]],
    ["bggRating", [6, 2, 4, 1, 5, 3], [5, 1, 2, 4, 6, 3]],
    ["myRating", [2, 4, 1, 5, 3, 6], [5, 1, 2, 4, 3, 6]],
    ["weight", [6, 2, 4, 1, 5, 3], [5, 1, 2, 4, 6, 3]],
    ["playingTime", [2, 4, 6, 1, 5, 3], [5, 1, 6, 2, 4, 3]],
    ["playCount", [3, 6, 2, 4, 1, 5], [5, 1, 2, 4, 3, 6]],
    ["lastPlay", [2, 4, 1, 5, 3, 6], [5, 1, 2, 4, 3, 6]],
    ["acquisitionDate", [5, 1, 2, 4, 3, 6], [2, 4, 1, 5, 3, 6]],
  ])(
    "sorts by %s, with missing values last and ties by name",
    async (sort, ascending, descending) => {
      const asIds = (positions: number[]) => positions.map((position) => 900500 + position);

      expect(idsOf(await search({ sort, direction: "asc" }))).toEqual(asIds(ascending));
      expect(idsOf(await search({ sort, direction: "desc" }))).toEqual(asIds(descending));
    },
  );

  it("sorts by name in ascending order when the request names no sort", async () => {
    const result = await organizer.readJson<SearchResult>(
      await organizer.post("/api/games/search", { filter: sortShelf }),
    );

    expect(idsOf(result)).toEqual([900501, 900502, 900503, 900504, 900505, 900506]);
  });
});

describe("game details", () => {
  it("returns the details of a game with the numbers of the organizer", async () => {
    const result = await search({ sort: "name", direction: "asc", limit: 1 });

    expect(result.games).toEqual([
      {
        bggId: 900501,
        name: "Sort Alpha",
        type: "base_game",
        yearPublished: 2001,
        imageUrl: null,
        minPlayers: 2,
        maxPlayers: 4,
        minPlaytimeMinutes: 30,
        maxPlaytimeMinutes: 60,
        bggRating: 8,
        bggRank: 10,
        weight: 3,
        myRating: 9,
        playCount: 3,
        lastPlayedOn: "2023-03-03",
        acquisitionDate: "2020-01-01",
      },
    ]);
  });

  it("uses the best rating and the latest acquisition date over several copies", async () => {
    const response = await organizer.post("/api/games/search", {
      filter: filterOf(
        criterion({
          criterion: "collectionStatus",
          match: { type: "hasAllOf", values: ["own", "wishlist"] },
        }),
      ),
      limit: 200,
    });
    const { games } = await organizer.readJson<SearchResult>(response);

    expect(games.find((game) => game.bggId === 900209)).toMatchObject({
      myRating: 9,
      acquisitionDate: "2022-02-02",
      playCount: 0,
      lastPlayedOn: null,
    });
  });

  it("does not count the plays of other users", async () => {
    const result = await search({ sort: "name", direction: "asc" });

    expect(result.games.find((game) => game.bggId === 900506)).toMatchObject({
      playCount: 0,
      lastPlayedOn: null,
    });
  });

  it("adds up the quantity of every play of a game", async () => {
    const result = await search({ sort: "name", direction: "asc" });

    expect(result.games.find((game) => game.bggId === 900505)).toMatchObject({
      playCount: 10,
      lastPlayedOn: "2024-04-04",
    });
  });
});

describe("paging", () => {
  it("returns the requested page and the total of all matching games", async () => {
    const result = await search({ sort: "name", direction: "asc", limit: 2, offset: 2 });

    expect(result.total).toBe(6);
    expect(idsOf(result)).toEqual([900503, 900504]);
  });

  it("returns the games that are left on the last page", async () => {
    const result = await search({ sort: "name", direction: "asc", limit: 4, offset: 4 });

    expect(result.total).toBe(6);
    expect(idsOf(result)).toEqual([900505, 900506]);
  });

  it("returns no games and the total for a page past the end", async () => {
    const result = await search({ sort: "name", direction: "asc", limit: 10, offset: 50 });

    expect(result).toEqual({ total: 6, games: [] });
  });

  it("returns 50 games when the request names no limit", async () => {
    const response = await organizer.post("/api/games/search", {});
    const result = await organizer.readJson<SearchResult>(response);

    expect(result.games).toHaveLength(50);
    expect(result.total).toBeGreaterThan(50);
  });

  it("gives the same total as the count endpoint", async () => {
    const countResponse = await organizer.post("/api/games/count", { filter: sortShelf });

    expect(await organizer.readJson(countResponse)).toEqual({ count: 6 });
  });

  it.each([
    ["a limit of 0", { limit: 0 }],
    ["a limit above 200", { limit: 201 }],
    ["a negative offset", { offset: -1 }],
    ["an unknown sort", { sort: "popularity" }],
    ["an unknown direction", { direction: "sideways" }],
  ])("refuses %s", async (_description, body) => {
    const response = await organizer.post("/api/games/search", body);

    expect(response.status).toBe(400);
  });
});

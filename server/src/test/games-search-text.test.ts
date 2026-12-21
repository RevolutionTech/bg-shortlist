import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createOrganizerClient,
  criterion,
  filterOf,
  type OrganizerClient,
} from "./organizer-client";
import { createTestContext, type TestContext } from "./test-context";

let context: TestContext;
let organizer: OrganizerClient;

beforeAll(async () => {
  context = await createTestContext();
  organizer = createOrganizerClient(context);
});
afterAll(async () => {
  await context.close();
});

async function searchNames(search: string, filter?: unknown) {
  const response = await organizer.post("/api/games/search", { search, filter, limit: 200 });
  expect(response.status).toBe(200);
  const { games, total } = await organizer.readJson<{ games: { name: string }[]; total: number }>(
    response,
  );
  return { names: games.map((game) => game.name), total };
}

describe("search text", () => {
  it("matches part of the name, ignoring case", async () => {
    expect((await searchNames("CARCASS")).names).toEqual(["Carcassonne"]);
  });

  it("matches an alternate name and shows the main name", async () => {
    expect((await searchNames("siedler")).names).toEqual(["Catan"]);
  });

  it("ignores apostrophes and punctuation in the name and in the text", async () => {
    expect((await searchNames("collectors edition")).names).toEqual(["Azul"]);
    expect((await searchNames("collector's: edition")).names).toEqual(["Azul"]);
  });

  it("finds nothing when no name contains the text", async () => {
    expect(await searchNames("zzzz")).toEqual({ names: [], total: 0 });
  });

  it("treats % and _ as plain characters, not as wildcards", async () => {
    // Normalization turns both into spaces, so they never match "any text".
    expect((await searchNames("c%n")).names).toEqual([]);
    expect((await searchNames("c_tan")).names).toEqual([]);
  });

  it("does not use a search that has no letters or digits to narrow the result", async () => {
    const { total } = await searchNames("!!!");
    const everything = await organizer.post("/api/games/count", {});
    expect(total).toBe((await organizer.readJson<{ count: number }>(everything)).count);
  });

  it("combines with the filter: a game must match both", async () => {
    const wishlisted = filterOf(
      criterion({
        criterion: "collectionStatus",
        match: { type: "isOneOf", values: ["wishlist"] },
      }),
    );
    expect((await searchNames("collection", wishlisted)).names).toEqual([
      "Collection Two Copies Own And Wishlist",
      "Collection Wishlist Only",
    ]);
  });

  it("counts the games that match the search", async () => {
    const response = await organizer.post("/api/games/count", { search: "catan" });
    expect(await organizer.readJson(response)).toEqual({ count: 1 });
  });

  it("refuses an empty search and a search that is too long", async () => {
    expect((await organizer.post("/api/games/count", { search: "   " })).status).toBe(400);
    expect((await organizer.post("/api/games/count", { search: "a".repeat(101) })).status).toBe(
      400,
    );
  });
});

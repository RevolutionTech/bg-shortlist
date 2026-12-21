import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createOrganizerClient,
  criterion,
  filterOf,
  type MatchOf,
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

// Plays of LucasConnors in the fixtures:
//   900401: 1 at Home          900405: none
//   900402: 3 at Home (one row) 900406: 4 at Home, but by another user
//   900403: 2 at Home, 1 at Cafe 900407: 5 at Home (two rows)
//   900404: 1 at Cafe           900408: 2 without a location
const countedBy = (match: MatchOf<"playCount">, not = false) =>
  organizer.matchingIds(
    filterOf(criterion({ criterion: "playCount", match }, { not })),
    900401,
    900408,
  );

const countedAt = (location: string, match: MatchOf<"playCountAtLocation">) =>
  organizer.matchingIds(
    filterOf(criterion({ criterion: "playCountAtLocation", location, match })),
    900401,
    900408,
  );

describe("play count", () => {
  it("adds up the quantity of all plays of a game", async () => {
    expect(await countedBy({ type: "equals", count: 3 })).toEqual([900402, 900403]);
  });

  it("matches games played at least a number of times", async () => {
    expect(await countedBy({ type: "atLeast", count: 3 })).toEqual([900402, 900403, 900407]);
  });

  it("matches games played at most a number of times, and treats no plays as zero", async () => {
    expect(await countedBy({ type: "atMost", count: 1 })).toEqual([900401, 900404, 900405, 900406]);
  });

  it("matches both ends of a range", async () => {
    expect(await countedBy({ type: "between", from: 2, to: 3 })).toEqual([900402, 900403, 900408]);
  });

  it("matches games with zero plays", async () => {
    expect(await countedBy({ type: "equals", count: 0 })).toEqual([900405, 900406]);
  });

  it("matches played games", async () => {
    expect(await countedBy({ type: "played" })).toEqual([
      900401, 900402, 900403, 900404, 900407, 900408,
    ]);
  });

  it("matches games that were never played, and ignores plays of other users", async () => {
    expect(await countedBy({ type: "notPlayed" })).toEqual([900405, 900406]);
  });

  it("matches played games when notPlayed is negated", async () => {
    expect(await countedBy({ type: "notPlayed" }, true)).toEqual([
      900401, 900402, 900403, 900404, 900407, 900408,
    ]);
  });
});

describe("play count at a location", () => {
  it("counts only the plays at the location", async () => {
    expect(await countedAt("Home", { type: "equals", count: 2 })).toEqual([900403]);
  });

  it("matches games played at the location", async () => {
    expect(await countedAt("Home", { type: "played" })).toEqual([900401, 900402, 900403, 900407]);
    expect(await countedAt("Cafe", { type: "played" })).toEqual([900403, 900404]);
  });

  it("matches games with enough plays at the location", async () => {
    expect(await countedAt("Home", { type: "atLeast", count: 2 })).toEqual([
      900402, 900403, 900407,
    ]);
  });

  it("matches games with a count in a range at the location", async () => {
    expect(await countedAt("Home", { type: "between", from: 1, to: 2 })).toEqual([900401, 900403]);
  });

  it("matches games never played at the location, even when played elsewhere", async () => {
    expect(await countedAt("Cafe", { type: "notPlayed" })).toEqual([
      900401, 900402, 900405, 900406, 900407, 900408,
    ]);
  });

  it("compares the location exactly", async () => {
    expect(await countedAt("home", { type: "played" })).toEqual([]);
  });
});

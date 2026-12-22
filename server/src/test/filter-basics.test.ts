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

describe("game type", () => {
  const matching = (values: ("base_game" | "expansion")[], not = false) =>
    organizer.matchingIds(
      filterOf(criterion({ criterion: "gameType", match: { type: "isOneOf", values } }, { not })),
      900101,
      900103,
    );

  it("matches games of the chosen type", async () => {
    expect(await matching(["expansion"])).toEqual([900102]);
  });

  it("matches games of any of several types, and never a game with no type", async () => {
    expect(await matching(["base_game", "expansion"])).toEqual([900101, 900102]);
  });

  it("matches a game with no type when the criterion is negated", async () => {
    expect(await matching(["base_game"], true)).toEqual([900102, 900103]);
  });
});

describe("year published", () => {
  const matching = (match: MatchOf<"yearPublished">, not = false) =>
    organizer.matchingIds(
      filterOf(criterion({ criterion: "yearPublished", match }, { not })),
      900111,
      900115,
    );

  it("matches an exact year", async () => {
    expect(await matching({ type: "equals", year: 2010 })).toEqual([900111]);
  });

  it("matches earlier years, including a negative year, but not a missing year", async () => {
    expect(await matching({ type: "before", year: 2015 })).toEqual([900111, 900114]);
  });

  it("matches later years", async () => {
    expect(await matching({ type: "after", year: 2010 })).toEqual([900112, 900115]);
  });

  it("matches both ends of a range", async () => {
    expect(await matching({ type: "between", from: 2010, to: 2015 })).toEqual([900111, 900112]);
  });

  it("matches a missing year when the criterion is negated", async () => {
    expect(await matching({ type: "before", year: 2015 }, true)).toEqual([900112, 900113, 900115]);
  });
});

describe("playing time", () => {
  const matching = (match: MatchOf<"playingTime">, not = false) =>
    organizer.matchingIds(
      filterOf(criterion({ criterion: "playingTime", match }, { not })),
      900121,
      900126,
    );

  it("fits within a time when the longest time is not above it", async () => {
    // 20-40, 45 (only a minimum), 15-15. Not 90 (only a maximum), 60-120 or the missing time.
    expect(await matching({ type: "fitsWithin", minutes: 60 })).toEqual([900121, 900122, 900126]);
  });

  it("takes at least a time when the shortest time is not below it", async () => {
    // 45 (only a minimum), 90 (only a maximum) and 60-120. Not 20-40, 15-15 or the missing time.
    expect(await matching({ type: "atLeast", minutes: 45 })).toEqual([900122, 900123, 900125]);
  });

  it("is between two times when the whole range is inside, ends included", async () => {
    expect(await matching({ type: "between", from: 15, to: 45 })).toEqual([900121, 900122, 900126]);
  });

  it("matches a game with no time when an at least criterion is negated", async () => {
    expect(await matching({ type: "atLeast", minutes: 45 }, true)).toEqual([
      900121, 900124, 900126,
    ]);
  });

  it("matches a game with no time when the criterion is negated", async () => {
    expect(await matching({ type: "fitsWithin", minutes: 60 }, true)).toEqual([
      900123, 900124, 900125,
    ]);
  });
});

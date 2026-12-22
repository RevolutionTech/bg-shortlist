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

describe("official player count", () => {
  const matching = (match: MatchOf<"officialPlayerCount">, not = false) =>
    organizer.matchingIds(
      filterOf(criterion({ criterion: "officialPlayerCount", match }, { not })),
      900131,
      900136,
    );

  it("supports a count when it is between the minimum and the maximum", async () => {
    expect(await matching({ type: "supports", players: 3 })).toEqual([900131, 900133, 900134]);
  });

  it("supports all of a range", async () => {
    expect(await matching({ type: "supportsAllOf", from: 2, to: 4 })).toEqual([900131, 900134]);
  });

  it("matches exactly the minimum and maximum", async () => {
    expect(await matching({ type: "exactly", from: 2, to: 4 })).toEqual([900131]);
    expect(await matching({ type: "exactly", from: 3, to: 3 })).toEqual([900133]);
  });

  it("matches games with a missing count when the criterion is negated", async () => {
    expect(await matching({ type: "supports", players: 3 }, true)).toEqual([
      900132, 900135, 900136,
    ]);
  });
});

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

type Statuses = Extract<MatchOf<"collectionStatus">, { values: unknown }>["values"];

const withStatus = (type: "isOneOf" | "hasAllOf", values: Statuses, not = false) =>
  organizer.matchingIds(
    filterOf(criterion({ criterion: "collectionStatus", match: { type, values } }, { not })),
    900201,
    900214,
  );

describe("collection status", () => {
  it("matches own", async () => {
    expect(await withStatus("isOneOf", ["own"])).toEqual([900201, 900209, 900210, 900214]);
  });

  it("matches previously owned", async () => {
    expect(await withStatus("isOneOf", ["prev_owned"])).toEqual([900202]);
  });

  it("matches for trade", async () => {
    expect(await withStatus("isOneOf", ["for_trade"])).toEqual([900203]);
  });

  it("matches want", async () => {
    expect(await withStatus("isOneOf", ["want"])).toEqual([900204]);
  });

  it("matches want to play on any copy", async () => {
    expect(await withStatus("isOneOf", ["want_to_play"])).toEqual([900205, 900210, 900214]);
  });

  it("matches want to buy", async () => {
    expect(await withStatus("isOneOf", ["want_to_buy"])).toEqual([900206]);
  });

  it("matches wishlist on any copy", async () => {
    expect(await withStatus("isOneOf", ["wishlist"])).toEqual([900207, 900209]);
  });

  it("matches preordered", async () => {
    expect(await withStatus("isOneOf", ["preordered"])).toEqual([900208]);
  });

  it("matches a game that has any of the listed statuses", async () => {
    expect(await withStatus("isOneOf", ["want_to_play", "wishlist"])).toEqual([
      900205, 900207, 900209, 900210, 900214,
    ]);
  });

  it("needs every listed status, on one copy or spread over several copies", async () => {
    // 900210 has both statuses on one copy. 900214 has them on two copies.
    // 900209 has own and wishlist, so it lacks want to play.
    expect(await withStatus("hasAllOf", ["own", "want_to_play"])).toEqual([900210, 900214]);
    expect(await withStatus("hasAllOf", ["own", "wishlist"])).toEqual([900209]);
  });

  it("never matches a game that is not in the collection, belongs to another user, or has no status", async () => {
    const everyStatus: Statuses = [
      "own",
      "prev_owned",
      "for_trade",
      "want",
      "want_to_play",
      "want_to_buy",
      "wishlist",
      "preordered",
    ];
    expect(await withStatus("isOneOf", everyStatus, true)).toEqual([900211, 900212, 900213]);
  });
});

describe("inventory location", () => {
  const atLocation = (values: string[], not = false) =>
    organizer.matchingIds(
      filterOf(
        criterion({ criterion: "inventoryLocation", match: { type: "isOneOf", values } }, { not }),
      ),
      900220,
      900225,
    );

  const withoutLocation = (firstId: number, lastId: number, not = false) =>
    organizer.matchingIds(
      filterOf(criterion({ criterion: "inventoryLocation", match: { type: "hasNone" } }, { not })),
      firstId,
      lastId,
    );

  it("matches a game when any copy is at the location", async () => {
    expect(await atLocation(["Shelf A"])).toEqual([900220, 900221]);
    expect(await atLocation(["Shelf B"])).toEqual([900221, 900222]);
  });

  it("ignores the inventory location of another user", async () => {
    expect(await atLocation(["Shelf A"])).not.toContain(900225);
  });

  it("matches a game in the collection when no copy has a location", async () => {
    expect(await withoutLocation(900220, 900225)).toEqual([900223]);
  });

  it("does not match a game that is not in the collection", async () => {
    expect(await withoutLocation(900211, 900211)).toEqual([]);
    expect(await withoutLocation(900211, 900211, true)).toEqual([900211]);
  });
});

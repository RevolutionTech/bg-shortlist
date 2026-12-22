import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FilterDefinition, FilterNode } from "../filters/definition";
import {
  createOrganizerClient,
  criterion,
  filterOf,
  group,
  type OrganizerClient,
  reference,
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
beforeEach(async () => {
  await context.clearShortlistData();
});

// Collection status of the games 900201 to 900214 in the fixtures:
//   own: 900201 900209 900210 900214     want to play: 900205 900210 900214
//   wishlist: 900207 900209              not in the collection: 900211 900212 900213
const owned = (not = false) =>
  criterion(
    { criterion: "collectionStatus", match: { type: "isOneOf", values: ["own"] } },
    { not },
  );
const wishlisted = () =>
  criterion({ criterion: "collectionStatus", match: { type: "isOneOf", values: ["wishlist"] } });
const wantedToPlay = (not = false) =>
  criterion(
    { criterion: "collectionStatus", match: { type: "isOneOf", values: ["want_to_play"] } },
    { not },
  );

const matching = (filter: FilterDefinition | undefined) =>
  organizer.matchingIds(filter, 900201, 900214);

async function saveFilter(name: string, definition: FilterDefinition) {
  const response = await organizer.post("/api/filters", { name, definition });
  expect(response.status).toBe(201);
  return (await organizer.readJson<{ id: string }>(response)).id;
}

describe("combining criteria", () => {
  it("AND keeps the games that match every child", async () => {
    expect(await matching(filterOf(owned(), wantedToPlay()))).toEqual([900210, 900214]);
  });

  it("OR keeps the games that match any child", async () => {
    const filter: FilterDefinition = { version: 1, root: group("or", [owned(), wishlisted()]) };
    expect(await matching(filter)).toEqual([900201, 900207, 900209, 900210, 900214]);
  });

  it("NOT on a criterion keeps the games that do not match, including games with no data", async () => {
    expect(await matching(filterOf(owned(true)))).toEqual([
      900202, 900203, 900204, 900205, 900206, 900207, 900208, 900211, 900212, 900213,
    ]);
  });

  it("NOT on a group negates the whole group", async () => {
    const filter = filterOf(group("or", [owned(), wishlisted()], { not: true }));
    expect(await matching(filter)).toEqual([
      900202, 900203, 900204, 900205, 900206, 900208, 900211, 900212, 900213,
    ]);
  });

  it("nests groups four levels deep", async () => {
    // own or wishlist, but not want to play: 900201 900207 900209
    const filter = filterOf(
      group("or", [group("and", [group("or", [owned(), wishlisted()]), wantedToPlay(true)])]),
    );
    expect(await matching(filter)).toEqual([900201, 900207, 900209]);
  });
});

describe("filters with no effect", () => {
  it("matches every game when there is no filter", async () => {
    const [{ count: expected }] = (await context.db.execute(
      sql`select count(*)::integer as count from bgg.games`,
    )) as unknown as [{ count: number }];

    const withoutFilter = await organizer.post("/api/games/count", {});
    const withEmptyRoot = await organizer.post("/api/games/count", { filter: filterOf() });

    expect(await organizer.readJson(withoutFilter)).toEqual({ count: expected });
    expect(await organizer.readJson(withEmptyRoot)).toEqual({ count: expected });
  });

  it("drops an empty group instead of matching nothing", async () => {
    expect(await matching(filterOf(owned(), group("and", [])))).toEqual([
      900201, 900209, 900210, 900214,
    ]);
    expect(await matching(filterOf(group("or", [owned(), group("or", [])])))).toEqual([
      900201, 900209, 900210, 900214,
    ]);
  });

  it("drops an empty group even when it is negated", async () => {
    expect(await matching(filterOf(owned(), group("and", [], { not: true })))).toEqual([
      900201, 900209, 900210, 900214,
    ]);
  });

  it("drops a group whose children all drop", async () => {
    const hollowGroup = group("or", [group("and", []), group("and", [], { not: true })], {
      not: true,
    });
    expect(await matching(filterOf(owned(), hollowGroup))).toEqual([
      900201, 900209, 900210, 900214,
    ]);
  });
});

describe("saved filter references", () => {
  it("uses the games of the referenced filter", async () => {
    const ownedFilterId = await saveFilter("Owned", filterOf(owned()));

    expect(await matching(filterOf(reference(ownedFilterId)))).toEqual([
      900201, 900209, 900210, 900214,
    ]);
  });

  it("negates a reference", async () => {
    const ownedFilterId = await saveFilter("Owned", filterOf(owned()));

    expect(await matching(filterOf(reference(ownedFilterId, { not: true })))).toEqual([
      900202, 900203, 900204, 900205, 900206, 900207, 900208, 900211, 900212, 900213,
    ]);
  });

  it("drops a reference to a filter with no effect, even when negated", async () => {
    const emptyFilterId = await saveFilter("Nothing", filterOf());

    expect(await matching(filterOf(owned(), reference(emptyFilterId, { not: true })))).toEqual([
      900201, 900209, 900210, 900214,
    ]);
  });

  it("follows references through several filters", async () => {
    // C: own. B: C and not wishlist. A: B and not want to play.
    const filterC = await saveFilter("C", filterOf(owned()));
    const filterB = await saveFilter(
      "B",
      filterOf(
        reference(filterC),
        criterion(
          { criterion: "collectionStatus", match: { type: "isOneOf", values: ["wishlist"] } },
          { not: true },
        ),
      ),
    );
    const filterA = await saveFilter("A", filterOf(reference(filterB), wantedToPlay(true)));

    expect(await matching(filterOf(reference(filterA)))).toEqual([900201]);
  });

  it("uses the current definition of the referenced filter on each request", async () => {
    const referencedId = await saveFilter("Referenced", filterOf(owned()));
    const filter = filterOf(reference(referencedId));
    expect(await matching(filter)).toEqual([900201, 900209, 900210, 900214]);

    await organizer.patch(`/api/filters/${referencedId}`, { definition: filterOf(wishlisted()) });

    expect(await matching(filter)).toEqual([900207, 900209]);
  });

  it("refuses a reference to a filter that does not exist", async () => {
    const response = await organizer.post("/api/games/count", {
      filter: filterOf(reference("00000000-0000-4000-8000-000000000000")),
    });

    expect(response.status).toBe(400);
    expect(await organizer.readJson(response)).toEqual({
      error: "unknown_filter",
      filterIds: ["00000000-0000-4000-8000-000000000000"],
    });
  });

  it("refuses to expand references that form a cycle in the stored filters", async () => {
    // The save already refuses cycles. Write the rows directly to test the second guard.
    const firstId = await saveFilter("First", filterOf());
    const secondId = await saveFilter("Second", filterOf(reference(firstId)));
    await context.db.execute(
      sql`update bg_shortlist.saved_filters
          set definition = ${JSON.stringify(filterOf(reference(secondId)))}::jsonb
          where id = ${firstId}`,
    );

    const response = await organizer.post("/api/games/count", {
      filter: filterOf(reference(firstId)),
    });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({
      error: "reference_cycle",
      path: [firstId, secondId, firstId],
    });
  });
});

describe("filter size limits", () => {
  function nestedGroups(depth: number): FilterNode {
    return depth === 1 ? group("and", [owned()]) : group("and", [nestedGroups(depth - 1)]);
  }

  it("accepts groups nested eight levels deep", async () => {
    const response = await organizer.post("/api/games/count", {
      filter: { version: 1, root: nestedGroups(8) },
    });

    expect(response.status).toBe(200);
  });

  it("refuses groups nested nine levels deep", async () => {
    const response = await organizer.post("/api/games/count", {
      filter: { version: 1, root: nestedGroups(9) },
    });

    expect(response.status).toBe(400);
  });

  it("accepts 200 nodes and refuses 201", async () => {
    const accepted = await organizer.post("/api/games/count", {
      filter: filterOf(...Array.from({ length: 199 }, () => owned())),
    });
    const refused = await organizer.post("/api/games/count", {
      filter: filterOf(...Array.from({ length: 200 }, () => owned())),
    });

    expect(accepted.status).toBe(200);
    expect(refused.status).toBe(400);
  });
});

describe("invalid definitions", () => {
  const countWith = (filter: unknown) => organizer.post("/api/games/count", { filter });

  it("refuses an unknown version", async () => {
    expect((await countWith({ version: 2, root: group("and", []) })).status).toBe(400);
  });

  it("refuses a criterion with an empty list of values", async () => {
    const response = await countWith(
      filterOf({
        kind: "criterion",
        not: false,
        criterion: "mechanic",
        match: { type: "hasAnyOf", values: [] },
      } as never),
    );

    expect(response.status).toBe(400);
  });

  it("refuses a range that ends before it starts", async () => {
    const response = await countWith(
      filterOf(
        criterion({ criterion: "yearPublished", match: { type: "between", from: 2020, to: 2010 } }),
      ),
    );

    expect(response.status).toBe(400);
  });

  it("refuses a criterion that does not exist", async () => {
    const response = await countWith(
      filterOf({ kind: "criterion", not: false, criterion: "favoriteColor" } as never),
    );

    expect(response.status).toBe(400);
  });
});

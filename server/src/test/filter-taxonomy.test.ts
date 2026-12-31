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

// Mechanics (9001 dice, 9002 cards, 9003 workers) and families (9101, 9102, 9103):
//   900301: mechanics 9001 9002 9003, families 9101 9102
//   900302: mechanics 9001 9002,      family 9101
//   900303: mechanic 9001,            family 9102
//   900304: none
//   900305: mechanic 9003,            families 9101 9102 9103
const mechanicIds = (type: "hasAnyOf" | "hasAllOf", values: number[], not = false) =>
  organizer.matchingIds(
    filterOf(criterion({ criterion: "mechanic", match: { type, values } }, { not })),
    900301,
    900305,
  );

const familyIds = (type: "hasAnyOf" | "hasAllOf", values: number[], not = false) =>
  organizer.matchingIds(
    filterOf(criterion({ criterion: "family", match: { type, values } }, { not })),
    900301,
    900305,
  );

describe("mechanic", () => {
  it("matches games with any of the mechanics", async () => {
    expect(await mechanicIds("hasAnyOf", [9002])).toEqual([900301, 900302]);
    expect(await mechanicIds("hasAnyOf", [9001, 9003])).toEqual([900301, 900302, 900303, 900305]);
  });

  it("matches games with all of the mechanics", async () => {
    expect(await mechanicIds("hasAllOf", [9001, 9002])).toEqual([900301, 900302]);
    expect(await mechanicIds("hasAllOf", [9001, 9002, 9003])).toEqual([900301]);
    expect(await mechanicIds("hasAllOf", [9003])).toEqual([900301, 900305]);
  });

  it("counts a mechanic listed twice once", async () => {
    expect(await mechanicIds("hasAllOf", [9001, 9001])).toEqual([900301, 900302, 900303]);
  });

  it("matches games without the mechanic when negated, including games with no mechanics", async () => {
    expect(await mechanicIds("hasAnyOf", [9001], true)).toEqual([900304, 900305]);
  });

  it("matches nothing for a mechanic that no game has", async () => {
    expect(await mechanicIds("hasAnyOf", [999999])).toEqual([]);
  });
});

describe("family", () => {
  it("matches games with any of the families", async () => {
    expect(await familyIds("hasAnyOf", [9103])).toEqual([900305]);
    expect(await familyIds("hasAnyOf", [9101])).toEqual([900301, 900302, 900305]);
  });

  it("matches games with all of the families", async () => {
    expect(await familyIds("hasAllOf", [9101, 9102])).toEqual([900301, 900305]);
  });

  it("matches only the game with no families when negated for every family", async () => {
    expect(await familyIds("hasAnyOf", [9101, 9102, 9103], true)).toEqual([900304]);
  });
});

// Categories (9201 dice, 9202 cards, 9203 animals) and primary publishers (9301, 9302, 9303):
//   900311: categories 9201 9202 9203, publisher 9301
//   900312: categories 9201 9202,      publisher 9302
//   900313: category 9201,             publisher 9303
//   900314: no categories,             publisher 9301
//   900315: category 9203,             no publisher
const categoryIds = (type: "hasAnyOf" | "hasAllOf", values: number[], not = false) =>
  organizer.matchingIds(
    filterOf(criterion({ criterion: "category", match: { type, values } }, { not })),
    900311,
    900315,
  );

const publisherIds = (values: number[], not = false) =>
  organizer.matchingIds(
    filterOf(
      criterion({ criterion: "primaryPublisher", match: { type: "isOneOf", values } }, { not }),
    ),
    900311,
    900315,
  );

describe("category", () => {
  it("matches games with any of the categories", async () => {
    expect(await categoryIds("hasAnyOf", [9202])).toEqual([900311, 900312]);
    expect(await categoryIds("hasAnyOf", [9202, 9203])).toEqual([900311, 900312, 900315]);
  });

  it("matches games with all of the categories", async () => {
    expect(await categoryIds("hasAllOf", [9201, 9202])).toEqual([900311, 900312]);
    expect(await categoryIds("hasAllOf", [9201, 9202, 9203])).toEqual([900311]);
  });

  it("matches games without the category when negated, including games with no categories", async () => {
    expect(await categoryIds("hasAnyOf", [9201], true)).toEqual([900314, 900315]);
    expect(await categoryIds("hasAllOf", [9201, 9203], true)).toEqual([
      900312, 900313, 900314, 900315,
    ]);
  });
});

describe("primary publisher", () => {
  it("matches the games of one publisher", async () => {
    expect(await publisherIds([9301])).toEqual([900311, 900314]);
  });

  it("matches the games of any of several publishers", async () => {
    expect(await publisherIds([9302, 9303])).toEqual([900312, 900313]);
  });

  it("matches other publishers when negated, including games with no publisher", async () => {
    expect(await publisherIds([9301], true)).toEqual([900312, 900313, 900315]);
  });
});

describe("tags", () => {
  // Tags of LucasConnors: 900801 has A and B, 900802 has A, 900803 has B and C, 900804 has none.
  // OtherPerson tagged 900805 with A.
  const taggedIds = (type: "hasAnyOf" | "hasAllOf" | "hasNone", values: string[]) =>
    organizer.matchingIds(
      filterOf(criterion({ criterion: "tags", match: { type, values } })),
      900801,
      900805,
    );

  it("matches games with any of the tags", async () => {
    expect(await taggedIds("hasAnyOf", ["Tag A"])).toEqual([900801, 900802]);
  });

  it("matches games with all of the tags", async () => {
    expect(await taggedIds("hasAllOf", ["Tag A", "Tag B"])).toEqual([900801]);
  });

  it("compares tags exactly", async () => {
    expect(await taggedIds("hasAnyOf", ["tag a"])).toEqual([]);
  });

  it("matches games without the tag, including untagged games and tags of other users", async () => {
    // The tags are not complete yet, so an untagged game matches "has none".
    expect(await taggedIds("hasNone", ["Tag A"])).toEqual([900803, 900804, 900805]);
    expect(await taggedIds("hasNone", ["Tag A", "Tag B"])).toEqual([900804, 900805]);
  });
});

describe("collection", () => {
  // Collections: 9001 has 900901 900902 900903, 9002 has 900902 900903, 9003 has 900903.
  const collectionIds = (type: "isInAnyOf" | "isInAllOf", values: number[], not = false) =>
    organizer.matchingIds(
      filterOf(criterion({ criterion: "collection", match: { type, values } }, { not })),
      900901,
      900904,
    );

  it("matches games in any of the collections", async () => {
    expect(await collectionIds("isInAnyOf", [9002])).toEqual([900902, 900903]);
    expect(await collectionIds("isInAnyOf", [9001, 9003])).toEqual([900901, 900902, 900903]);
  });

  it("matches games in all of the collections", async () => {
    expect(await collectionIds("isInAllOf", [9001, 9002])).toEqual([900902, 900903]);
    expect(await collectionIds("isInAllOf", [9001, 9002, 9003])).toEqual([900903]);
  });

  it("matches games in no collection when negated", async () => {
    expect(await collectionIds("isInAnyOf", [9001, 9002, 9003], true)).toEqual([900904]);
  });
});

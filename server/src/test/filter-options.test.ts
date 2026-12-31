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

type Available = { values: { value: string | number; gameCount: number }[] };

async function available(body: Record<string, unknown>) {
  const response = await organizer.post("/api/filter-options/available", body);
  expect(response.status).toBe(200);
  return (await organizer.readJson<Available>(response)).values;
}

describe("filter options", () => {
  it("lists mechanics and families by name", async () => {
    const response = await organizer.get("/api/filter-options");
    const options = await organizer.readJson<{
      mechanics: { id: number; name: string }[];
      families: { id: number; name: string }[];
    }>(response);
    expect(options.mechanics).toEqual([
      { id: 9002, name: "Test Mechanic Cards" },
      { id: 9001, name: "Test Mechanic Dice" },
      { id: 9003, name: "Test Mechanic Workers" },
    ]);
    expect(options.families.map((family) => family.name)).toEqual([
      "Test Family Gamma",
      "Test Series: Alpha",
      "Test Series: Beta",
    ]);
  });

  it("lists categories and publishers by name", async () => {
    const response = await organizer.get("/api/filter-options");
    const options = await organizer.readJson<{
      categories: { id: number; name: string }[];
      publishers: { id: number; name: string }[];
    }>(response);
    expect(options.categories).toEqual([
      { id: 9203, name: "Test Category Animals" },
      { id: 9202, name: "Test Category Cards" },
      { id: 9201, name: "Test Category Dice" },
    ]);
    expect(options.publishers).toEqual([
      { id: 9302, name: "Test Publisher Alpha" },
      { id: 9303, name: "Test Publisher Mike" },
      { id: 9301, name: "Test Publisher Zulu" },
    ]);
  });

  it("lists the inventory locations, play locations and tags of the organizer only", async () => {
    const response = await organizer.get("/api/filter-options");
    const options = await organizer.readJson<{
      inventoryLocations: string[];
      playLocations: string[];
      tags: string[];
    }>(response);
    // Shelf A also exists for another user. It must show once.
    expect(options.inventoryLocations).toEqual(["Shelf A", "Shelf B"]);
    expect(options.playLocations).toEqual(["Cafe", "Home"]);
    expect(options.tags).toEqual(["Tag A", "Tag B", "Tag C"]);
  });

  it("lists the collections with their kind and location", async () => {
    const response = await organizer.get("/api/filter-options");
    const { collections } = await organizer.readJson<{
      collections: { id: number; name: string; kind: string; location: string | null }[];
    }>(response);
    expect(collections).toContainEqual({
      id: 9001,
      name: "Test Cafe",
      kind: "cafe",
      location: "Testville",
    });
    expect(collections.map((collection) => collection.name)).toEqual(
      [...collections.map((collection) => collection.name)].sort(),
    );
  });

  it("refuses a request without a token", async () => {
    const response = await context.request("/api/filter-options");
    expect(response.status).toBe(401);
  });
});

describe("available values", () => {
  const taxonomyGames = filterOf(
    criterion({
      criterion: "mechanic",
      match: { type: "hasAnyOf", values: [9001, 9002, 9003] },
    }),
  );

  it("counts the games for each value", async () => {
    // 900301: dice cards workers. 900302: dice cards. 900303: dice. 900305: workers.
    expect(await available({ option: "mechanic", filter: taxonomyGames })).toEqual([
      { value: 9001, gameCount: 3 },
      { value: 9002, gameCount: 2 },
      { value: 9003, gameCount: 2 },
    ]);
  });

  it("leaves out values that no matching game has", async () => {
    const onlyWorkers = filterOf(
      criterion({ criterion: "mechanic", match: { type: "hasAnyOf", values: [9003] } }),
    );
    const values = await available({ option: "family", filter: onlyWorkers });
    expect(values).toEqual([
      { value: 9101, gameCount: 2 },
      { value: 9102, gameCount: 2 },
      { value: 9103, gameCount: 1 },
    ]);
    const onlyOneMechanic = filterOf(
      criterion({ criterion: "mechanic", match: { type: "hasAnyOf", values: [9001] } }),
      criterion({ criterion: "family", match: { type: "hasAnyOf", values: [9102] } }),
    );
    expect(await available({ option: "mechanic", filter: onlyOneMechanic })).toEqual([
      { value: 9001, gameCount: 2 },
      { value: 9002, gameCount: 1 },
      { value: 9003, gameCount: 1 },
    ]);
  });

  // 900311: three categories, publisher 9301. 900312: dice cards, 9302. 900313: dice, 9303.
  // 900314: publisher 9301. 900315: animals, no publisher.
  const namedTaxonomy = { search: "taxonomy" };

  it("counts the games of each category", async () => {
    expect(await available({ option: "category", ...namedTaxonomy })).toEqual([
      { value: 9201, gameCount: 3 },
      { value: 9202, gameCount: 2 },
      { value: 9203, gameCount: 2 },
    ]);
  });

  it("counts the games of each publisher, with no value for a missing publisher", async () => {
    expect(await available({ option: "primaryPublisher", ...namedTaxonomy })).toEqual([
      { value: 9301, gameCount: 2 },
      { value: 9302, gameCount: 1 },
      { value: 9303, gameCount: 1 },
    ]);
  });

  it("counts a game once for a value that it has on several rows", async () => {
    // Game 900221 has copies on Shelf A and Shelf B. Game 900222 has Shelf B on one copy.
    const filter = filterOf(
      criterion({
        criterion: "inventoryLocation",
        match: { type: "isOneOf", values: ["Shelf A", "Shelf B"] },
      }),
    );
    expect(await available({ option: "inventoryLocation", filter })).toEqual([
      { value: "Shelf A", gameCount: 2 },
      { value: "Shelf B", gameCount: 2 },
    ]);
  });

  it("uses the plays and tags of the organizer only", async () => {
    const tagValues = await available({ option: "tag" });
    expect(tagValues).toEqual([
      { value: "Tag A", gameCount: 2 },
      { value: "Tag B", gameCount: 2 },
      { value: "Tag C", gameCount: 1 },
    ]);
    // The plays of the other user at Home must not count.
    expect(await available({ option: "playLocation" })).toEqual([
      { value: "Home", gameCount: 8 },
      { value: "Cafe", gameCount: 3 },
    ]);
  });

  it("counts the games of each collection", async () => {
    const cafeAndConvention = filterOf(
      criterion({ criterion: "collection", match: { type: "isInAnyOf", values: [9001, 9002] } }),
    );
    expect(await available({ option: "collection", filter: cafeAndConvention })).toEqual([
      { value: 9001, gameCount: 3 },
      { value: 9002, gameCount: 2 },
      { value: 9003, gameCount: 1 },
    ]);
  });

  it("applies the search text", async () => {
    expect(await available({ option: "collection", search: "venue in cafe" })).toEqual([
      { value: 9001, gameCount: 2 },
      { value: 9002, gameCount: 2 },
      { value: 9003, gameCount: 1 },
    ]);
  });

  it("answers with no values for a filter that matches no game", async () => {
    const nothing = filterOf(
      criterion({ criterion: "yearPublished", match: { type: "equals", year: 1 } }),
    );
    expect(await available({ option: "mechanic", filter: nothing })).toEqual([]);
  });

  it("refuses an unknown option", async () => {
    const response = await organizer.post("/api/filter-options/available", { option: "color" });
    expect(response.status).toBe(400);
  });
});

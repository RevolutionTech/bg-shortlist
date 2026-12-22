import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { shortlists } from "../db/schema";
import type { FilterDefinition } from "../filters/definition";
import {
  createOrganizerClient,
  criterion,
  filterOf,
  type OrganizerClient,
  reference,
} from "./organizer-client";
import {
  createTestContext,
  FAR_FUTURE_DATE,
  LONG_PAST_DATE,
  type TestContext,
} from "./test-context";

type SavedFilterBody = {
  id: string;
  name: string;
  definition: FilterDefinition;
  createdAt: string;
  updatedAt: string;
  definitionUpdatedAt: string;
  isFavourite: boolean;
};
type Usages = {
  filters: { id: string; name: string }[];
  shortlists: { id: string; name: string; phase: string }[];
};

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

const ownedFilter = filterOf(
  criterion({ criterion: "collectionStatus", match: { type: "isOneOf", values: ["own"] } }),
);
const wishlistFilter = filterOf(
  criterion({ criterion: "collectionStatus", match: { type: "isOneOf", values: ["wishlist"] } }),
);

async function createFilter(name: string, definition: FilterDefinition = ownedFilter) {
  const response = await organizer.post("/api/filters", { name, definition });
  expect(response.status).toBe(201);
  return organizer.readJson<SavedFilterBody>(response);
}

async function readUsages(filterId: string) {
  const response = await organizer.get(`/api/filters/${filterId}/usages`);
  expect(response.status).toBe(200);
  return organizer.readJson<Usages>(response);
}

async function readFilter(filterId: string) {
  return organizer.readJson<SavedFilterBody>(await organizer.get(`/api/filters/${filterId}`));
}

async function seedShortlistUsing(
  filterId: string,
  seed: { name: string; status: "draft" | "open"; endDate: string },
) {
  const [shortlist] = await context.db
    .insert(shortlists)
    .values({
      name: seed.name,
      startDate: "2000-01-01",
      endDate: seed.endDate,
      status: seed.status,
      sourceFilterId: filterId,
      filterDefinition: {},
    })
    .returning();
  if (!shortlist) throw new Error("Seeding the shortlist failed.");
  return shortlist.id;
}

describe("access", () => {
  it("refuses a request without a token", async () => {
    const response = await context.app.request("/api/filters");

    expect(response.status).toBe(401);
  });

  it("refuses to create a filter without a token", async () => {
    const response = await context.app.request("/api/filters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Owned", definition: ownedFilter }),
    });

    expect(response.status).toBe(401);
  });

  it("refuses to count games without a token", async () => {
    const response = await context.app.request("/api/games/count", { method: "POST" });

    expect(response.status).toBe(401);
  });

  it("refuses to search games without a token", async () => {
    const response = await context.app.request("/api/games/search", { method: "POST" });

    expect(response.status).toBe(401);
  });
});

describe("create, read and list", () => {
  it("creates a filter and reads it back", async () => {
    const created = await createFilter("Owned games");

    const response = await organizer.get(`/api/filters/${created.id}`);

    expect(response.status).toBe(200);
    expect(await organizer.readJson<SavedFilterBody>(response)).toEqual(created);
    expect(created.name).toBe("Owned games");
    expect(created.definition).toEqual(ownedFilter);
  });

  it("removes spaces around the name", async () => {
    const created = await createFilter("  Owned games  ");

    expect(created.name).toBe("Owned games");
  });

  it("lists the filters by name without their definitions", async () => {
    await createFilter("Gamma");
    await createFilter("Alpha");
    await createFilter("Beta");

    const response = await organizer.get("/api/filters");
    const { filters } = await organizer.readJson<{ filters: Record<string, unknown>[] }>(response);

    expect(filters.map((filter) => filter.name)).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(filters[0]).not.toHaveProperty("definition");
    expect(filters[0]).toHaveProperty("definitionUpdatedAt");
  });

  it("answers 404 for a filter that does not exist", async () => {
    const response = await organizer.get("/api/filters/00000000-0000-4000-8000-000000000000");

    expect(response.status).toBe(404);
  });

  it("answers 404 for an id that is not a UUID", async () => {
    const response = await organizer.get("/api/filters/not-an-id");

    expect(response.status).toBe(404);
  });

  it("refuses a blank name", async () => {
    const response = await organizer.post("/api/filters", {
      name: "   ",
      definition: ownedFilter,
    });

    expect(response.status).toBe(400);
  });

  it("refuses a name of more than 100 characters", async () => {
    const response = await organizer.post("/api/filters", {
      name: "x".repeat(101),
      definition: ownedFilter,
    });

    expect(response.status).toBe(400);
  });

  it("refuses an invalid definition", async () => {
    const response = await organizer.post("/api/filters", {
      name: "Broken",
      definition: { version: 1, root: { kind: "group" } },
    });

    expect(response.status).toBe(400);
  });
});

describe("names", () => {
  it("refuses a name that another filter has, ignoring case and outer spaces", async () => {
    await createFilter("Owned games");

    const response = await organizer.post("/api/filters", {
      name: "  owned GAMES ",
      definition: ownedFilter,
    });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({ error: "name_taken" });
  });

  it("refuses to rename a filter to a name that another filter has", async () => {
    await createFilter("Owned games");
    const other = await createFilter("Other");

    const response = await organizer.patch(`/api/filters/${other.id}`, { name: "owned games" });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({ error: "name_taken" });
    expect((await readFilter(other.id)).name).toBe("Other");
  });

  it("lets a filter keep its name when it is saved again", async () => {
    const created = await createFilter("Owned games");

    const response = await organizer.patch(`/api/filters/${created.id}`, {
      name: "OWNED GAMES",
      definition: wishlistFilter,
    });

    expect(response.status).toBe(200);
    expect((await readFilter(created.id)).name).toBe("OWNED GAMES");
  });
});

describe("update", () => {
  it("renames a filter without changing the time of its last definition change", async () => {
    const created = await createFilter("Before");

    const response = await organizer.patch(`/api/filters/${created.id}`, { name: "After" });
    const updated = await organizer.readJson<SavedFilterBody>(response);

    expect(response.status).toBe(200);
    expect(updated.name).toBe("After");
    expect(updated.definition).toEqual(ownedFilter);
    expect(updated.definitionUpdatedAt).toBe(created.definitionUpdatedAt);
    expect(Date.parse(updated.updatedAt)).toBeGreaterThan(Date.parse(created.updatedAt));
  });

  it("moves the time of the last definition change when the definition changes", async () => {
    const created = await createFilter("Owned games");

    const response = await organizer.patch(`/api/filters/${created.id}`, {
      definition: wishlistFilter,
    });
    const updated = await organizer.readJson<SavedFilterBody>(response);

    expect(updated.definition).toEqual(wishlistFilter);
    expect(updated.name).toBe("Owned games");
    expect(Date.parse(updated.definitionUpdatedAt)).toBeGreaterThan(
      Date.parse(created.definitionUpdatedAt),
    );
  });

  it("refuses an update with nothing to change", async () => {
    const created = await createFilter("Owned games");

    const response = await organizer.patch(`/api/filters/${created.id}`, {});

    expect(response.status).toBe(400);
  });

  it("answers 404 for a filter that does not exist", async () => {
    const response = await organizer.patch("/api/filters/00000000-0000-4000-8000-000000000000", {
      name: "Nothing",
    });

    expect(response.status).toBe(404);
  });
});

describe("favourites", () => {
  const MISSING_ID = "00000000-0000-4000-8000-000000000000";

  async function setFavourite(filterId: string, favourite: boolean) {
    return organizer.put(`/api/filters/${filterId}/favourite`, { favourite });
  }

  async function listNames() {
    const { filters } = await organizer.readJson<{ filters: SavedFilterBody[] }>(
      await organizer.get("/api/filters"),
    );
    return filters.map((filter) => filter.name);
  }

  it("starts a new filter as not a favourite", async () => {
    const created = await createFilter("Owned games");

    expect(created.isFavourite).toBe(false);
  });

  it("marks a filter as a favourite and clears it again", async () => {
    const created = await createFilter("Owned games");

    const marked = await organizer.readJson<SavedFilterBody>(await setFavourite(created.id, true));
    expect(marked.isFavourite).toBe(true);
    expect((await readFilter(created.id)).isFavourite).toBe(true);

    const cleared = await organizer.readJson<SavedFilterBody>(
      await setFavourite(created.id, false),
    );
    expect(cleared.isFavourite).toBe(false);
    expect((await readFilter(created.id)).isFavourite).toBe(false);
  });

  it("answers 404 for a filter that does not exist", async () => {
    const response = await setFavourite(MISSING_ID, true);

    expect(response.status).toBe(404);
  });

  it("refuses a body without a true or false value", async () => {
    const created = await createFilter("Owned games");

    const response = await organizer.put(`/api/filters/${created.id}/favourite`, {
      favourite: "yes",
    });

    expect(response.status).toBe(400);
  });

  it("refuses a request without a token", async () => {
    const created = await createFilter("Owned games");

    const response = await context.app.request(`/api/filters/${created.id}/favourite`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ favourite: true }),
    });

    expect(response.status).toBe(401);
    expect((await readFilter(created.id)).isFavourite).toBe(false);
  });

  it("lists the favourites first, then the other filters, each by name", async () => {
    await createFilter("Alpha");
    const beta = await createFilter("Beta");
    await createFilter("Gamma");
    const delta = await createFilter("Delta");
    await setFavourite(delta.id, true);
    await setFavourite(beta.id, true);

    expect(await listNames()).toEqual(["Beta", "Delta", "Alpha", "Gamma"]);
  });

  it("does not count a star as an edit of the filter", async () => {
    const created = await createFilter("Owned games");

    const marked = await organizer.readJson<SavedFilterBody>(await setFavourite(created.id, true));

    expect(marked.updatedAt).toBe(created.updatedAt);
    expect(marked.definitionUpdatedAt).toBe(created.definitionUpdatedAt);
  });

  it("still counts a rename as an edit after a star", async () => {
    const created = await createFilter("Before");
    await setFavourite(created.id, true);

    const renamed = await organizer.readJson<SavedFilterBody>(
      await organizer.patch(`/api/filters/${created.id}`, { name: "After" }),
    );

    expect(renamed.isFavourite).toBe(true);
    expect(Date.parse(renamed.updatedAt)).toBeGreaterThan(Date.parse(created.updatedAt));
  });

  it("makes a copy that is not a favourite", async () => {
    const original = await createFilter("Owned games");
    await setFavourite(original.id, true);

    const copy = await organizer.readJson<SavedFilterBody>(
      await organizer.post(`/api/filters/${original.id}/duplicate`),
    );

    expect(copy.isFavourite).toBe(false);
    expect((await readFilter(original.id)).isFavourite).toBe(true);
  });

  it("lists the filters that use a filter with favourites first", async () => {
    const base = await createFilter("Base");
    const zulu = await createFilter("Zulu", filterOf(reference(base.id)));
    await createFilter("Alpha", filterOf(reference(base.id)));
    await setFavourite(zulu.id, true);

    const usages = await readUsages(base.id);

    expect(usages.filters.map((filter) => filter.name)).toEqual(["Zulu", "Alpha"]);
  });
});

describe("duplicate", () => {
  it("copies the filter under a new name", async () => {
    const original = await createFilter("Owned games");

    const response = await organizer.post(`/api/filters/${original.id}/duplicate`);
    const copy = await organizer.readJson<SavedFilterBody>(response);

    expect(response.status).toBe(201);
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe("Owned games (copy)");
    expect(copy.definition).toEqual(original.definition);
  });

  it("numbers the next copies", async () => {
    const original = await createFilter("Owned games");

    await organizer.post(`/api/filters/${original.id}/duplicate`);
    const second = await organizer.readJson<SavedFilterBody>(
      await organizer.post(`/api/filters/${original.id}/duplicate`),
    );
    const third = await organizer.readJson<SavedFilterBody>(
      await organizer.post(`/api/filters/${original.id}/duplicate`),
    );

    expect(second.name).toBe("Owned games (copy 2)");
    expect(third.name).toBe("Owned games (copy 3)");
  });

  it("keeps the copy of a long name within 100 characters", async () => {
    const original = await createFilter("x".repeat(100));

    const copy = await organizer.readJson<SavedFilterBody>(
      await organizer.post(`/api/filters/${original.id}/duplicate`),
    );

    expect([...copy.name].length).toBeLessThanOrEqual(100);
    expect(copy.name.endsWith(" (copy)")).toBe(true);
  });

  it("registers the references of the copy", async () => {
    const referenced = await createFilter("Referenced");
    const original = await createFilter("Original", filterOf(reference(referenced.id)));

    await organizer.post(`/api/filters/${original.id}/duplicate`);

    expect((await readUsages(referenced.id)).filters.map((filter) => filter.name)).toEqual([
      "Original",
      "Original (copy)",
    ]);
  });

  it("answers 404 for a filter that does not exist", async () => {
    const response = await organizer.post(
      "/api/filters/00000000-0000-4000-8000-000000000000/duplicate",
    );

    expect(response.status).toBe(404);
  });
});

describe("references", () => {
  it("refuses a reference to a filter that does not exist, and saves nothing", async () => {
    const missingId = "00000000-0000-4000-8000-000000000000";

    const response = await organizer.post("/api/filters", {
      name: "Broken",
      definition: filterOf(reference(missingId)),
    });

    expect(response.status).toBe(400);
    expect(await organizer.readJson(response)).toEqual({
      error: "unknown_filter",
      filterIds: [missingId],
    });
    const { filters } = await organizer.readJson<{ filters: unknown[] }>(
      await organizer.get("/api/filters"),
    );
    expect(filters).toEqual([]);
  });

  it("refuses a filter that references itself", async () => {
    const filter = await createFilter("Loop");

    const response = await organizer.patch(`/api/filters/${filter.id}`, {
      definition: filterOf(reference(filter.id)),
    });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({
      error: "reference_cycle",
      path: [filter.id, filter.id],
    });
    expect((await readFilter(filter.id)).definition).toEqual(ownedFilter);
  });

  it("refuses a cycle of two filters, and saves nothing", async () => {
    const first = await createFilter("First");
    const second = await createFilter("Second", filterOf(reference(first.id)));

    const response = await organizer.patch(`/api/filters/${first.id}`, {
      definition: filterOf(reference(second.id)),
    });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({
      error: "reference_cycle",
      path: [first.id, second.id, first.id],
    });
    expect((await readFilter(first.id)).definition).toEqual(ownedFilter);
    expect((await readUsages(second.id)).filters).toEqual([]);
  });

  it("refuses a cycle of three filters, and saves nothing", async () => {
    const first = await createFilter("First");
    const second = await createFilter("Second", filterOf(reference(first.id)));
    const third = await createFilter("Third", filterOf(reference(second.id)));

    const response = await organizer.patch(`/api/filters/${first.id}`, {
      definition: filterOf(reference(third.id)),
    });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({
      error: "reference_cycle",
      path: [first.id, third.id, second.id, first.id],
    });
    expect((await readFilter(first.id)).definition).toEqual(ownedFilter);
    expect((await readUsages(third.id)).filters).toEqual([]);
  });

  it("lets two filters reference the same filter", async () => {
    const shared = await createFilter("Shared");
    const left = await createFilter("Left", filterOf(reference(shared.id)));
    const right = await createFilter("Right", filterOf(reference(shared.id), reference(left.id)));

    expect(right.id).toBeDefined();
    expect((await readUsages(shared.id)).filters.map((filter) => filter.name)).toEqual([
      "Left",
      "Right",
    ]);
  });

  it("lets only one of two saves that would close a cycle together succeed", async () => {
    const first = await createFilter("First");
    const second = await createFilter("Second");

    const responses = await Promise.all([
      organizer.patch(`/api/filters/${first.id}`, { definition: filterOf(reference(second.id)) }),
      organizer.patch(`/api/filters/${second.id}`, { definition: filterOf(reference(first.id)) }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
  });

  it("keeps the usages in step when a definition adds and removes a reference", async () => {
    const referenced = await createFilter("Referenced");
    const user = await createFilter("User");
    expect((await readUsages(referenced.id)).filters).toEqual([]);

    await organizer.patch(`/api/filters/${user.id}`, {
      definition: filterOf(reference(referenced.id)),
    });
    expect((await readUsages(referenced.id)).filters).toEqual([{ id: user.id, name: "User" }]);

    await organizer.patch(`/api/filters/${user.id}`, { definition: ownedFilter });
    expect((await readUsages(referenced.id)).filters).toEqual([]);
  });

  it("keeps the references when a filter is only renamed", async () => {
    const referenced = await createFilter("Referenced");
    const user = await createFilter("User", filterOf(reference(referenced.id)));

    await organizer.patch(`/api/filters/${user.id}`, { name: "Renamed user" });

    expect((await readUsages(referenced.id)).filters).toEqual([
      { id: user.id, name: "Renamed user" },
    ]);
  });
});

describe("usages and delete", () => {
  it("lists the filters and the Draft and Open shortlists that use a filter", async () => {
    const used = await createFilter("Used");
    const user = await createFilter("User", filterOf(reference(used.id)));
    const draftId = await seedShortlistUsing(used.id, {
      name: "Draft night",
      status: "draft",
      endDate: FAR_FUTURE_DATE,
    });
    const openId = await seedShortlistUsing(used.id, {
      name: "Open night",
      status: "open",
      endDate: FAR_FUTURE_DATE,
    });
    await seedShortlistUsing(used.id, {
      name: "Past night",
      status: "open",
      endDate: LONG_PAST_DATE,
    });

    expect(await readUsages(used.id)).toEqual({
      filters: [{ id: user.id, name: "User" }],
      shortlists: [
        { id: draftId, name: "Draft night", phase: "draft" },
        { id: openId, name: "Open night", phase: "open" },
      ],
    });
  });

  it("answers 404 for the usages of a filter that does not exist", async () => {
    const response = await organizer.get(
      "/api/filters/00000000-0000-4000-8000-000000000000/usages",
    );

    expect(response.status).toBe(404);
  });

  it("deletes a filter that nothing uses", async () => {
    const created = await createFilter("Unused");

    const response = await organizer.delete(`/api/filters/${created.id}`);

    expect(response.status).toBe(204);
    expect((await organizer.get(`/api/filters/${created.id}`)).status).toBe(404);
  });

  it("answers 404 when it deletes a filter that does not exist", async () => {
    const response = await organizer.delete("/api/filters/00000000-0000-4000-8000-000000000000");

    expect(response.status).toBe(404);
  });

  it("refuses to delete a filter that another filter references", async () => {
    const used = await createFilter("Used");
    const user = await createFilter("User", filterOf(reference(used.id)));

    const response = await organizer.delete(`/api/filters/${used.id}`);

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({
      error: "filter_in_use",
      usages: { filters: [{ id: user.id, name: "User" }], shortlists: [] },
    });
    expect((await organizer.get(`/api/filters/${used.id}`)).status).toBe(200);
  });

  it("refuses to delete a filter that a Draft shortlist uses", async () => {
    const used = await createFilter("Used");
    const shortlistId = await seedShortlistUsing(used.id, {
      name: "Draft night",
      status: "draft",
      endDate: FAR_FUTURE_DATE,
    });

    const response = await organizer.delete(`/api/filters/${used.id}`);

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({
      error: "filter_in_use",
      usages: {
        filters: [],
        shortlists: [{ id: shortlistId, name: "Draft night", phase: "draft" }],
      },
    });
  });

  it("refuses to delete a filter that an Open shortlist uses", async () => {
    const used = await createFilter("Used");
    await seedShortlistUsing(used.id, {
      name: "Open night",
      status: "open",
      endDate: FAR_FUTURE_DATE,
    });

    const response = await organizer.delete(`/api/filters/${used.id}`);

    expect(response.status).toBe(409);
    expect((await organizer.get(`/api/filters/${used.id}`)).status).toBe(200);
  });

  it("deletes a filter that only a Past shortlist uses, and the shortlist loses its source", async () => {
    const used = await createFilter("Used");
    const pastId = await seedShortlistUsing(used.id, {
      name: "Past night",
      status: "open",
      endDate: LONG_PAST_DATE,
    });

    const response = await organizer.delete(`/api/filters/${used.id}`);

    expect(response.status).toBe(204);
    const [past] = await context.db.select().from(shortlists).where(eq(shortlists.id, pastId));
    expect(past?.sourceFilterId).toBeNull();
  });

  it("removes the references of a deleted filter", async () => {
    const referenced = await createFilter("Referenced");
    const user = await createFilter("User", filterOf(reference(referenced.id)));

    await organizer.delete(`/api/filters/${user.id}`);

    expect((await readUsages(referenced.id)).filters).toEqual([]);
    expect((await organizer.delete(`/api/filters/${referenced.id}`)).status).toBe(204);
  });
});

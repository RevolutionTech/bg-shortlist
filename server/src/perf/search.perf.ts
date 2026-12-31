import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asOrganizer } from "../db/roles";
import type { FilterDefinition } from "../filters/definition";
import { compileWhereFor, countQuery, pageQuery } from "../games/search";
import {
  createOrganizerClient,
  criterion,
  filterOf,
  group,
  type OrganizerClient,
  reference,
} from "../test/organizer-client";
import { createTestContext, type TestContext } from "../test/test-context";

// NFR-1: a count and the first page of a search finish in under one second, on a database with
// the size of the real one.
const LIMIT_MILLISECONDS = 1000;
const MEASURED_RUNS = 3;

let context: TestContext;
let organizer: OrganizerClient;

function perfDatabaseUrl() {
  const url = process.env.PERF_DATABASE_URL;
  if (!url)
    throw new Error("PERF_DATABASE_URL is not set. Copy server/.env.example to server/.env.");
  return url;
}

let mainFilter: FilterDefinition;

async function deleteSavedFilters() {
  await context.db.execute(sql`delete from bg_shortlist.filter_references`);
  await context.db.execute(sql`delete from bg_shortlist.saved_filters`);
}

beforeAll(async () => {
  context = await createTestContext({ databaseUrl: perfDatabaseUrl() });
  organizer = createOrganizerClient(context);
  await deleteSavedFilters();
  mainFilter = await buildMainFilter();
});
afterAll(async () => {
  await deleteSavedFilters();
  await context.close();
});

async function saveFilter(name: string, definition: FilterDefinition) {
  const response = await organizer.post("/api/filters", { name, definition });
  expect(response.status).toBe(201);
  return (await organizer.readJson<{ id: string }>(response)).id;
}

// F2 is nested in F1, and F1 is nested in the main filter.
async function buildMainFilter() {
  const innerId = await saveFilter(
    "Perf inner",
    filterOf(
      group("or", [
        criterion({
          criterion: "family",
          match: {
            type: "hasAnyOf",
            values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
          },
        }),
        criterion({ criterion: "yearPublished", match: { type: "between", from: 1990, to: 2024 } }),
      ]),
    ),
  );
  const outerId = await saveFilter(
    "Perf outer",
    filterOf(
      reference(innerId),
      criterion({ criterion: "playingTime", match: { type: "between", from: 30, to: 120 } }),
    ),
  );
  return filterOf(
    reference(outerId),
    criterion({ criterion: "officialPlayerCount", match: { type: "supports", players: 4 } }),
    group("or", [
      group("and", [
        criterion({ criterion: "recommendedPlayerCount", players: 4, insufficientData: "include" }),
        criterion(
          { criterion: "bestPlayerCount", players: 3, insufficientData: "exclude" },
          { not: true },
        ),
      ]),
      group("and", [
        criterion({
          criterion: "collectionStatus",
          match: { type: "isOneOf", values: ["own", "wishlist", "want_to_play"] },
        }),
        criterion({ criterion: "playCount", match: { type: "atLeast", count: 1 } }, { not: true }),
      ]),
      criterion({ criterion: "category", match: { type: "hasAllOf", values: [1, 2] } }),
      criterion({
        criterion: "primaryPublisher",
        match: {
          type: "isOneOf",
          values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
        },
      }),
      criterion({ criterion: "mechanic", match: { type: "hasAllOf", values: [1, 2] } }),
      criterion({ criterion: "collection", match: { type: "isInAnyOf", values: [1, 2, 3] } }),
    ]),
    group(
      "and",
      [
        criterion(
          { criterion: "tags", match: { type: "hasNone", values: ["Tag 1", "Tag 2"] } },
          { not: true },
        ),
        criterion({ criterion: "playCount", match: { type: "atLeast", count: 3 } }),
        criterion({
          criterion: "playCount",
          match: { type: "atLeast", count: 1 },
          location: { type: "isOneOf", values: ["Location 1", "Location 2"] },
          players: { type: "atLeast", players: 4 },
          playedOn: { from: "2015-01-01" },
        }),
      ],
      { not: true },
    ),
  );
}

async function timeIn(milliseconds: number[], work: () => Promise<Response>) {
  const startedAt = performance.now();
  const response = await work();
  milliseconds.push(performance.now() - startedAt);
  expect(response.status).toBe(200);
  return response;
}

describe("filter speed on 20,000 games", () => {
  it("answers a count and a first page of a search in under one second", async () => {
    const filter = mainFilter;
    const searchBody = { filter, sort: "playCount", direction: "desc", limit: 50, offset: 0 };

    await timeIn([], () => organizer.post("/api/games/count", { filter }));
    await timeIn([], () => organizer.post("/api/games/search", searchBody));

    const countTimes: number[] = [];
    const searchTimes: number[] = [];
    let total = 0;
    for (let run = 0; run < MEASURED_RUNS; run += 1) {
      const countResponse = await timeIn(countTimes, () =>
        organizer.post("/api/games/count", { filter }),
      );
      const searchResponse = await timeIn(searchTimes, () =>
        organizer.post("/api/games/search", searchBody),
      );
      total = (await organizer.readJson<{ count: number }>(countResponse)).count;
      const { games } = await organizer.readJson<{ games: unknown[] }>(searchResponse);
      expect(games).toHaveLength(50);
    }

    const format = (times: number[]) => times.map((time) => `${Math.round(time)} ms`).join(", ");
    console.log(`Matching games: ${total} of 20,000`);
    console.log(`Count:  ${format(countTimes)}`);
    console.log(`Search: ${format(searchTimes)}`);
    expect(total).toBeGreaterThan(0);
    expect(Math.max(...countTimes)).toBeLessThan(LIMIT_MILLISECONDS);
    expect(Math.max(...searchTimes)).toBeLessThan(LIMIT_MILLISECONDS);
  });

  it("answers an unfiltered search sorted by last play in under one second", async () => {
    const searchTimes: number[] = [];
    const body = { sort: "lastPlay", direction: "desc", limit: 50, offset: 0 };

    await timeIn([], () => organizer.post("/api/games/search", body));
    for (let run = 0; run < MEASURED_RUNS; run += 1) {
      await timeIn(searchTimes, () => organizer.post("/api/games/search", body));
    }

    console.log(
      `Unfiltered search by last play: ${searchTimes.map((time) => `${Math.round(time)} ms`).join(", ")}`,
    );
    expect(Math.max(...searchTimes)).toBeLessThan(LIMIT_MILLISECONDS);
  });

  it("lists the values with results of publishers, categories, mechanics and families in under one second", async () => {
    const filter = mainFilter;
    for (const option of ["primaryPublisher", "category", "mechanic", "family"] as const) {
      const times: number[] = [];
      const body = { filter, option };

      await timeIn([], () => organizer.post("/api/filter-options/available", body));
      let valueCount = 0;
      for (let run = 0; run < MEASURED_RUNS; run += 1) {
        const response = await timeIn(times, () =>
          organizer.post("/api/filter-options/available", body),
        );
        valueCount = (await organizer.readJson<{ values: unknown[] }>(response)).values.length;
      }

      console.log(
        `Available ${option} values (${valueCount}): ${times.map((time) => `${Math.round(time)} ms`).join(", ")}`,
      );
      expect(valueCount).toBeGreaterThan(0);
      expect(Math.max(...times)).toBeLessThan(LIMIT_MILLISECONDS);
    }
  });

  it("counts and searches with a search text in under one second", async () => {
    const times: number[] = [];
    const body = { filter: mainFilter, search: "game 0", sort: "name", limit: 50, offset: 0 };

    await timeIn([], () => organizer.post("/api/games/search", body));
    for (let run = 0; run < MEASURED_RUNS; run += 1) {
      await timeIn(times, () => organizer.post("/api/games/search", body));
    }

    console.log(`Search with text: ${times.map((time) => `${Math.round(time)} ms`).join(", ")}`);
    expect(Math.max(...times)).toBeLessThan(LIMIT_MILLISECONDS);
  });

  it("picks a random game from the main filter in under one second", async () => {
    const times: number[] = [];
    const body = { filter: mainFilter };

    await timeIn([], () => organizer.post("/api/games/random", body));
    for (let run = 0; run < MEASURED_RUNS; run += 1) {
      const response = await timeIn(times, () => organizer.post("/api/games/random", body));
      expect((await organizer.readJson<{ game: unknown }>(response)).game).not.toBeNull();
    }

    console.log(`Random game: ${times.map((time) => `${Math.round(time)} ms`).join(", ")}`);
    expect(Math.max(...times)).toBeLessThan(LIMIT_MILLISECONDS);
  });

  it("prints the query plan for review", async () => {
    const filter = mainFilter;

    const plan = await asOrganizer(context.db, { role: "authenticated" }, async (transaction) => {
      const { context: filterContext, where } = await compileWhereFor(transaction, filter);
      const rows = await transaction.execute<Record<string, string>>(
        sql`explain (analyze, buffers) ${pageQuery(where, filterContext, { sort: "playCount", direction: "desc", limit: 50, offset: 0 })}`,
      );
      const countRows = await transaction.execute<Record<string, string>>(
        sql`explain (analyze, buffers) ${countQuery(where)}`,
      );
      return {
        page: rows.map((row) => row["QUERY PLAN"]).join("\n"),
        count: countRows.map((row) => row["QUERY PLAN"]).join("\n"),
      };
    });

    console.log(`EXPLAIN ANALYZE of the count query:\n${plan.count}`);
    console.log(`EXPLAIN ANALYZE of the first page query:\n${plan.page}`);
    expect(plan.page).toContain("Execution Time");
  });
});

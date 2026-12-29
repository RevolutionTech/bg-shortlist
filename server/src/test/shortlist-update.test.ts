import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { shortlists } from "../db/schema";
import {
  createOrganizerClient,
  filterOf,
  group,
  type OrganizerClient,
  reference,
} from "./organizer-client";
import {
  ALPHA,
  BRAVO,
  CHARLIE,
  DELTA,
  deleteTestGames,
  ECHO,
  FULL_GROUP_YEAR,
  GAME_ID_START,
  insertGame,
  insertManyGames,
  publishedIn,
  recordSync,
  SMALL_GROUP_YEAR,
  shortlistHelpers,
} from "./shortlist-helpers";
import { createTestContext, type TestContext } from "./test-context";

let context: TestContext;
let organizer: OrganizerClient;
let helpers: ReturnType<typeof shortlistHelpers>;

const OTHER_YEAR = 8200;
const NO_SUCH_ID = "00000000-0000-4000-8000-000000000000";

beforeAll(async () => {
  context = await createTestContext();
  organizer = createOrganizerClient(context);
  helpers = shortlistHelpers(context, organizer);
});
afterAll(async () => {
  await context.clearShortlistData();
  await deleteTestGames(context);
  await context.close();
});
beforeEach(async () => {
  await context.clearShortlistData();
  await deleteTestGames(context);
  await insertGame(context, { bggId: ALPHA, name: "Alpha", year: SMALL_GROUP_YEAR });
  await insertGame(context, { bggId: BRAVO, name: "Bravo", year: SMALL_GROUP_YEAR });
  await insertGame(context, { bggId: CHARLIE, name: "Charlie", year: SMALL_GROUP_YEAR });
  await insertGame(context, { bggId: DELTA, name: "Delta", year: OTHER_YEAR });
});

type Check = {
  updateAvailable: boolean;
  adds?: { bggId: number; name: string }[];
  removes?: { bggId: number; name: string }[];
  resultCount?: number;
};

async function check(shortlistId: string) {
  const response = await organizer.get(`/api/shortlists/${shortlistId}/update`);
  expect(response.status).toBe(200);
  return organizer.readJson<Check>(response);
}

async function setYear(bggId: number, year: number) {
  await context.db.execute(
    sql`update bgg.games set year_published = ${year} where bgg_id = ${bggId}`,
  );
}

async function createFromSavedFilter(
  name = "Small group",
  definition = publishedIn(SMALL_GROUP_YEAR),
) {
  const saved = await helpers.createSavedFilter(name, definition);
  const created = await helpers.create({ savedFilterId: saved.id });
  return { saved, created };
}

describe("checking for an update", () => {
  it("finds no update when nothing changed", async () => {
    const { created } = await createFromSavedFilter();

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("finds an update after the source filter changes, and lists the adds and removes", async () => {
    const { saved, created } = await createFromSavedFilter();

    await organizer.patch(`/api/filters/${saved.id}`, { definition: publishedIn(OTHER_YEAR) });

    expect(await check(created.id)).toEqual({
      updateAvailable: true,
      adds: [{ bggId: DELTA, name: "Delta" }],
      removes: [
        { bggId: ALPHA, name: "Alpha" },
        { bggId: BRAVO, name: "Bravo" },
        { bggId: CHARLIE, name: "Charlie" },
      ],
      resultCount: 1,
    });
  });

  it("finds no update when the filter changed but the games stay the same", async () => {
    const { saved, created } = await createFromSavedFilter();

    await organizer.patch(`/api/filters/${saved.id}`, {
      definition: filterOf(group("and", [publishedIn(SMALL_GROUP_YEAR).root])),
    });

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("finds no update when only the name of the source filter changed", async () => {
    const { saved, created } = await createFromSavedFilter();
    await setYear(DELTA, SMALL_GROUP_YEAR);

    await organizer.patch(`/api/filters/${saved.id}`, { name: "Renamed" });

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("does not look at the data until a sync succeeds", async () => {
    const { created } = await createFromSavedFilter();

    await setYear(DELTA, SMALL_GROUP_YEAR);

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("finds an update after a sync succeeds and the data changed", async () => {
    const { created } = await createFromSavedFilter();
    await setYear(DELTA, SMALL_GROUP_YEAR);

    await recordSync(context, "succeeded");

    expect(await check(created.id)).toMatchObject({
      updateAvailable: true,
      adds: [{ bggId: DELTA, name: "Delta" }],
      removes: [],
    });
  });

  it("finds no update after a sync succeeds and the games stay the same", async () => {
    const { created } = await createFromSavedFilter();

    await recordSync(context, "succeeded");

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("ignores a sync that failed", async () => {
    const { created } = await createFromSavedFilter();
    await setYear(DELTA, SMALL_GROUP_YEAR);

    await recordSync(context, "failed");

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("ignores a sync that finished before the last update", async () => {
    const { created } = await createFromSavedFilter();
    await setYear(DELTA, SMALL_GROUP_YEAR);

    await recordSync(context, "succeeded", "long ago");

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("finds an update when a saved filter that the source refers to changes", async () => {
    const inner = await helpers.createSavedFilter("Inner", publishedIn(SMALL_GROUP_YEAR));
    const { created } = await createFromSavedFilter("Outer", filterOf(reference(inner.id)));

    await organizer.patch(`/api/filters/${inner.id}`, { definition: publishedIn(OTHER_YEAR) });

    expect(await check(created.id)).toMatchObject({ updateAvailable: true });
  });

  it("finds an update when a saved filter two levels down changes", async () => {
    const inner = await helpers.createSavedFilter("Inner", publishedIn(SMALL_GROUP_YEAR));
    const middle = await helpers.createSavedFilter("Middle", filterOf(reference(inner.id)));
    const { created } = await createFromSavedFilter("Outer", filterOf(reference(middle.id)));

    await organizer.patch(`/api/filters/${inner.id}`, { definition: publishedIn(OTHER_YEAR) });

    expect(await check(created.id)).toMatchObject({ updateAvailable: true });
  });

  it("finds no update when a saved filter that the source does not use changes", async () => {
    const { created } = await createFromSavedFilter();
    const unrelated = await helpers.createSavedFilter("Unrelated", publishedIn(OTHER_YEAR));

    await organizer.patch(`/api/filters/${unrelated.id}`, {
      definition: publishedIn(SMALL_GROUP_YEAR),
    });

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("uses the stored filter of a shortlist from an unsaved filter", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await setYear(DELTA, SMALL_GROUP_YEAR);
    await recordSync(context, "succeeded");

    expect(await check(created.id)).toMatchObject({
      updateAvailable: true,
      adds: [{ bggId: DELTA, name: "Delta" }],
      removes: [],
    });
  });

  it("follows the saved filters that an unsaved filter refers to", async () => {
    const inner = await helpers.createSavedFilter("Inner", publishedIn(SMALL_GROUP_YEAR));
    const created = await helpers.create({ filter: filterOf(reference(inner.id)) });

    await organizer.patch(`/api/filters/${inner.id}`, { definition: publishedIn(OTHER_YEAR) });

    expect(await check(created.id)).toMatchObject({
      updateAvailable: true,
      adds: [{ bggId: DELTA, name: "Delta" }],
    });
  });

  it("finds no update when a saved filter that an unsaved filter does not use changes", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    const unrelated = await helpers.createSavedFilter("Unrelated", publishedIn(OTHER_YEAR));

    await organizer.patch(`/api/filters/${unrelated.id}`, {
      definition: publishedIn(SMALL_GROUP_YEAR),
    });

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("finds no update for a Past shortlist", async () => {
    const { saved, created } = await createFromSavedFilter();
    await organizer.patch(`/api/filters/${saved.id}`, { definition: publishedIn(OTHER_YEAR) });
    await helpers.makePast(created.id);

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("checks an Open shortlist too", async () => {
    const { saved, created } = await createFromSavedFilter();
    await helpers.open(created.id);

    await organizer.patch(`/api/filters/${saved.id}`, { definition: publishedIn(OTHER_YEAR) });

    expect(await check(created.id)).toMatchObject({ updateAvailable: true });
  });

  it("answers 404 for a shortlist that does not exist", async () => {
    const response = await organizer.get(`/api/shortlists/${NO_SUCH_ID}/update`);

    expect(response.status).toBe(404);
  });
});

describe("applying an update", () => {
  it("removes games that no longer match, adds new matches, and keeps what the organizer added", async () => {
    const { created } = await createFromSavedFilter();
    await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: DELTA });
    await setYear(CHARLIE, OTHER_YEAR);
    await insertGame(context, { bggId: ECHO, name: "Echo", year: SMALL_GROUP_YEAR });
    await recordSync(context, "succeeded");

    const response = await organizer.post(`/api/shortlists/${created.id}/update`);

    expect(response.status).toBe(200);
    expect(await organizer.readJson(response)).toEqual({ added: 1, removed: 1 });
    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, BRAVO, DELTA, ECHO]);
  });

  it("keeps a game that the organizer added by hand when the filter does not match it", async () => {
    const { created } = await createFromSavedFilter();
    await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: DELTA });
    await setYear(ALPHA, OTHER_YEAR);
    await recordSync(context, "succeeded");

    await organizer.post(`/api/shortlists/${created.id}/update`);

    const detail = await helpers.readDetail(created.id, "?sort=name&dir=asc");
    expect(detail.games.map((game) => [game.bggId, game.addedBy])).toEqual([
      [BRAVO, "filter"],
      [CHARLIE, "filter"],
      [DELTA, "organizer"],
    ]);
  });

  it("treats a game that the organizer put back by hand as a game of the organizer", async () => {
    const { created } = await createFromSavedFilter();
    await organizer.delete(`/api/shortlists/${created.id}/games/${ALPHA}`);
    await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: ALPHA });
    await setYear(ALPHA, OTHER_YEAR);
    await recordSync(context, "succeeded");

    expect(await check(created.id)).toEqual({ updateAvailable: false });
    expect(await helpers.activeGameIds(created.id)).toContain(ALPHA);
  });

  it("keeps out a game that the organizer removed by hand", async () => {
    const { saved, created } = await createFromSavedFilter();
    await organizer.delete(`/api/shortlists/${created.id}/games/${BRAVO}`);
    await organizer.patch(`/api/filters/${saved.id}`, {
      definition: filterOf(group("and", [publishedIn(SMALL_GROUP_YEAR).root])),
    });

    expect(await check(created.id)).toEqual({ updateAvailable: false });
    await organizer.post(`/api/shortlists/${created.id}/update`);

    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, CHARLIE]);
  });

  it("keeps out a game that the organizer added by hand and then removed", async () => {
    const { created } = await createFromSavedFilter();
    await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: DELTA });
    await organizer.delete(`/api/shortlists/${created.id}/games/${DELTA}`);
    await setYear(DELTA, SMALL_GROUP_YEAR);
    await recordSync(context, "succeeded");

    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("brings back a game that an earlier update removed", async () => {
    const { saved, created } = await createFromSavedFilter();
    await organizer.patch(`/api/filters/${saved.id}`, { definition: publishedIn(OTHER_YEAR) });
    await organizer.post(`/api/shortlists/${created.id}/update`);
    await organizer.patch(`/api/filters/${saved.id}`, {
      definition: publishedIn(SMALL_GROUP_YEAR),
    });

    await organizer.post(`/api/shortlists/${created.id}/update`);

    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, BRAVO, CHARLIE]);
  });

  it("shows the old marks again when a game that an update removed comes back", async () => {
    const { saved, created } = await createFromSavedFilter();
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [BRAVO]);
    await organizer.patch(`/api/filters/${saved.id}`, { definition: publishedIn(OTHER_YEAR) });
    await organizer.post(`/api/shortlists/${created.id}/update`);
    await organizer.patch(`/api/filters/${saved.id}`, {
      definition: publishedIn(SMALL_GROUP_YEAR),
    });

    await organizer.post(`/api/shortlists/${created.id}/update`);

    const detail = await helpers.readDetail(created.id);
    expect(detail.games.find((game) => game.bggId === BRAVO)?.upCount).toBe(1);
  });

  it("keeps the marks of a game that an update removed, hidden", async () => {
    const { saved, created } = await createFromSavedFilter();
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA]);
    await organizer.patch(`/api/filters/${saved.id}`, { definition: publishedIn(OTHER_YEAR) });

    await organizer.post(`/api/shortlists/${created.id}/update`);

    const detail = await helpers.readDetail(created.id);
    expect(detail.games.map((game) => game.bggId)).toEqual([DELTA]);
    expect(detail.participants.map((p) => p.responded)).toEqual([false]);
  });

  it("stores the current definition of the source filter and clears the update", async () => {
    const { saved, created } = await createFromSavedFilter();
    const newDefinition = publishedIn(OTHER_YEAR);
    await organizer.patch(`/api/filters/${saved.id}`, { definition: newDefinition });
    const [before] = await context.db
      .select()
      .from(shortlists)
      .where(eq(shortlists.id, created.id));

    await organizer.post(`/api/shortlists/${created.id}/update`);

    const [after] = await context.db.select().from(shortlists).where(eq(shortlists.id, created.id));
    expect(after?.filterDefinition).toEqual(newDefinition);
    expect(after?.filterAppliedAt.getTime()).toBeGreaterThan(
      before?.filterAppliedAt.getTime() ?? 0,
    );
    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("keeps the stored filter of an unsaved filter and clears the update", async () => {
    const definition = publishedIn(SMALL_GROUP_YEAR);
    const created = await helpers.create({ filter: definition });
    await setYear(DELTA, SMALL_GROUP_YEAR);
    await recordSync(context, "succeeded");

    await organizer.post(`/api/shortlists/${created.id}/update`);

    const [row] = await context.db.select().from(shortlists).where(eq(shortlists.id, created.id));
    expect(row?.filterDefinition).toEqual(definition);
    expect(await helpers.activeGameIds(created.id)).toContain(DELTA);
    expect(await check(created.id)).toEqual({ updateAvailable: false });
  });

  it("works on an Open shortlist", async () => {
    const { saved, created } = await createFromSavedFilter();
    await helpers.open(created.id);
    await organizer.patch(`/api/filters/${saved.id}`, { definition: publishedIn(OTHER_YEAR) });

    const response = await organizer.post(`/api/shortlists/${created.id}/update`);

    expect(await organizer.readJson(response)).toEqual({ added: 1, removed: 3 });
  });

  it("changes nothing and answers 0 and 0 when there is nothing to change", async () => {
    const { created } = await createFromSavedFilter();

    const response = await organizer.post(`/api/shortlists/${created.id}/update`);

    expect(await organizer.readJson(response)).toEqual({ added: 0, removed: 0 });
    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, BRAVO, CHARLIE]);
  });

  it("refuses to update a Past shortlist", async () => {
    const { saved, created } = await createFromSavedFilter();
    await organizer.patch(`/api/filters/${saved.id}`, { definition: publishedIn(OTHER_YEAR) });
    await helpers.makePast(created.id);

    const response = await organizer.post(`/api/shortlists/${created.id}/update`);

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({ error: "shortlist_past" });
    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, BRAVO, CHARLIE]);
  });

  it("answers 404 for a shortlist that does not exist", async () => {
    const response = await organizer.post(`/api/shortlists/${NO_SUCH_ID}/update`);

    expect(response.status).toBe(404);
  });
});

describe("the limit of 500 games", () => {
  it("reports the size after the update, and refuses to apply an update that is too big", async () => {
    await insertManyGames(context, {
      firstId: GAME_ID_START + 1000,
      count: 500,
      year: FULL_GROUP_YEAR,
    });
    const { created } = await createFromSavedFilter("Full", publishedIn(FULL_GROUP_YEAR));
    await insertGame(context, {
      bggId: GAME_ID_START + 9000,
      name: "Extra",
      year: FULL_GROUP_YEAR,
    });
    await recordSync(context, "succeeded");

    expect(await check(created.id)).toMatchObject({ updateAvailable: true, resultCount: 501 });
    const response = await organizer.post(`/api/shortlists/${created.id}/update`);

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({
      error: "too_many_games",
      count: 501,
      limit: 500,
    });
    expect(await helpers.activeGameIds(created.id)).toHaveLength(500);
  });
});

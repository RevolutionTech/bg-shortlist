import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { shortlistGames, shortlists } from "../db/schema";
import { createOrganizerClient, type OrganizerClient } from "./organizer-client";
import {
  ALPHA,
  BRAVO,
  CHARLIE,
  deleteTestGames,
  FULL_GROUP_YEAR,
  GAME_ID_START,
  insertGame,
  insertManyGames,
  OVERFULL_GROUP_YEAR,
  publishedIn,
  SMALL_GROUP_YEAR,
  shortlistHelpers,
  validShortlist,
} from "./shortlist-helpers";
import { createTestContext, type TestContext } from "./test-context";

let context: TestContext;
let organizer: OrganizerClient;
let helpers: ReturnType<typeof shortlistHelpers>;

beforeAll(async () => {
  context = await createTestContext();
  organizer = createOrganizerClient(context);
  helpers = shortlistHelpers(context, organizer);
  await deleteTestGames(context);
  await insertGame(context, { bggId: ALPHA, name: "Alpha", year: SMALL_GROUP_YEAR });
  await insertGame(context, { bggId: BRAVO, name: "Bravo", year: SMALL_GROUP_YEAR });
  await insertGame(context, { bggId: CHARLIE, name: "Charlie", year: SMALL_GROUP_YEAR });
  await insertManyGames(context, {
    firstId: GAME_ID_START + 1000,
    count: 500,
    year: FULL_GROUP_YEAR,
  });
  await insertManyGames(context, {
    firstId: GAME_ID_START + 2000,
    count: 501,
    year: OVERFULL_GROUP_YEAR,
  });
});
afterAll(async () => {
  await context.clearShortlistData();
  await deleteTestGames(context);
  await context.close();
});
beforeEach(async () => {
  await context.clearShortlistData();
});

const NO_SUCH_ID = "00000000-0000-4000-8000-000000000000";

describe("access", () => {
  const routes = [
    { method: "GET", path: "/api/shortlists" },
    { method: "POST", path: "/api/shortlists" },
    { method: "GET", path: `/api/shortlists/${NO_SUCH_ID}` },
    { method: "PATCH", path: `/api/shortlists/${NO_SUCH_ID}` },
    { method: "DELETE", path: `/api/shortlists/${NO_SUCH_ID}` },
    { method: "POST", path: `/api/shortlists/${NO_SUCH_ID}/open` },
    { method: "POST", path: `/api/shortlists/${NO_SUCH_ID}/games` },
    { method: "DELETE", path: `/api/shortlists/${NO_SUCH_ID}/games/13` },
    { method: "GET", path: `/api/shortlists/${NO_SUCH_ID}/update` },
    { method: "POST", path: `/api/shortlists/${NO_SUCH_ID}/update` },
  ];

  for (const { method, path } of routes) {
    it(`refuses ${method} ${path.replace(NO_SUCH_ID, ":id")} without a token`, async () => {
      const response = await context.app.request(path, { method });

      expect(response.status).toBe(401);
    });
  }

  it("refuses a token that is not an organizer token", async () => {
    const token = await context.signToken({ role: "anon" });

    const response = await context.app.request("/api/shortlists", {
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.status).toBe(401);
  });

  it("still serves the share link to a participant who has no token", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.open(created.id);

    const response = await context.request(`/api/share/${created.shareToken}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "open", name: "Friday game night" });
  });
});

describe("creating a shortlist", () => {
  it("copies the games of a saved filter and links the shortlist to it", async () => {
    const saved = await helpers.createSavedFilter("Small group", publishedIn(SMALL_GROUP_YEAR));

    const created = await helpers.create(
      { savedFilterId: saved.id },
      { location: "  The cafe  ", note: "Bring snacks." },
    );

    expect(created.phase).toBe("draft");
    expect(created.gameCount).toBe(3);
    const detail = await helpers.readDetail(created.id, "?sort=name&dir=asc");
    expect(detail.games.map((game) => game.bggId)).toEqual([ALPHA, BRAVO, CHARLIE]);
    expect(detail.games.every((game) => game.addedBy === "filter")).toBe(true);
    expect(detail.sourceFilter).toEqual({ id: saved.id, name: "Small group" });
    expect(detail).toMatchObject({
      name: "Friday game night",
      startDate: "2999-05-01",
      endDate: "2999-05-02",
      location: "The cafe",
      note: "Bring snacks.",
    });
  });

  it("keeps a copy of the saved filter definition", async () => {
    const definition = publishedIn(SMALL_GROUP_YEAR);
    const saved = await helpers.createSavedFilter("Small group", definition);

    const created = await helpers.create({ savedFilterId: saved.id });

    const [row] = await context.db.select().from(shortlists).where(eq(shortlists.id, created.id));
    expect(row?.filterDefinition).toEqual(definition);
    expect(row?.sourceFilterId).toBe(saved.id);
  });

  it("copies the games of an unsaved filter and has no source filter", async () => {
    const definition = publishedIn(SMALL_GROUP_YEAR);

    const created = await helpers.create({ filter: definition });

    const detail = await helpers.readDetail(created.id);
    expect(detail.games).toHaveLength(3);
    expect(detail.sourceFilter).toBeNull();
    const [row] = await context.db.select().from(shortlists).where(eq(shortlists.id, created.id));
    expect(row?.filterDefinition).toEqual(definition);
    expect(row?.sourceFilterId).toBeNull();
  });

  it("does not change the list when the BGG data changes later", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await insertGame(context, { bggId: GAME_ID_START + 50, name: "Late", year: SMALL_GROUP_YEAR });

    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, BRAVO, CHARLIE]);

    await context.db.execute(sql`delete from bgg.games where bgg_id = ${GAME_ID_START + 50}`);
  });

  it("does not change the list when the saved filter changes later", async () => {
    const saved = await helpers.createSavedFilter("Small group", publishedIn(SMALL_GROUP_YEAR));
    const created = await helpers.create({ savedFilterId: saved.id });

    await organizer.patch(`/api/filters/${saved.id}`, { definition: publishedIn(FULL_GROUP_YEAR) });

    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, BRAVO, CHARLIE]);
  });

  it("accepts a one-day event", async () => {
    const response = await organizer.post("/api/shortlists", {
      ...validShortlist,
      endDate: validShortlist.startDate,
      source: { filter: publishedIn(SMALL_GROUP_YEAR) },
    });

    expect(response.status).toBe(201);
  });

  it("stores an empty location and note as missing", async () => {
    const created = await helpers.create(
      { filter: publishedIn(SMALL_GROUP_YEAR) },
      { location: "  ", note: "" },
    );

    const detail = await helpers.readDetail(created.id);
    expect(detail.location).toBeNull();
    expect(detail.note).toBeNull();
  });

  const invalidInputs = [
    { label: "an empty name", change: { name: "   " } },
    { label: "a name over 100 characters", change: { name: "x".repeat(101) } },
    { label: "an end date before the start date", change: { endDate: "2999-04-30" } },
    { label: "a date that does not exist", change: { startDate: "2999-02-30" } },
    { label: "a location over 200 characters", change: { location: "x".repeat(201) } },
    { label: "a note over 2000 characters", change: { note: "x".repeat(2001) } },
  ];
  for (const { label, change } of invalidInputs) {
    it(`refuses ${label}`, async () => {
      const response = await organizer.post("/api/shortlists", {
        ...validShortlist,
        ...change,
        source: { filter: publishedIn(SMALL_GROUP_YEAR) },
      });

      expect(response.status).toBe(400);
      expect(await context.db.select().from(shortlists)).toHaveLength(0);
    });
  }

  it("says that the end date is before the start date", async () => {
    const response = await organizer.post("/api/shortlists", {
      ...validShortlist,
      endDate: "2999-04-30",
      source: { filter: publishedIn(SMALL_GROUP_YEAR) },
    });

    expect(await organizer.readJson(response)).toEqual({ error: "end_before_start" });
  });

  it("refuses a saved filter that does not exist", async () => {
    const response = await organizer.post("/api/shortlists", {
      ...validShortlist,
      source: { savedFilterId: NO_SUCH_ID },
    });

    expect(response.status).toBe(400);
    expect(await organizer.readJson(response)).toEqual({
      error: "unknown_filter",
      filterIds: [NO_SUCH_ID],
    });
  });

  it("refuses a request with no source", async () => {
    const response = await organizer.post("/api/shortlists", validShortlist);

    expect(response.status).toBe(400);
  });

  it("refuses a filter that matches more than 500 games, and says how many", async () => {
    const response = await organizer.post("/api/shortlists", {
      ...validShortlist,
      source: { filter: publishedIn(OVERFULL_GROUP_YEAR) },
    });

    expect(response.status).toBe(400);
    expect(await organizer.readJson(response)).toEqual({
      error: "too_many_games",
      count: 501,
      limit: 500,
    });
    expect(await context.db.select().from(shortlists)).toHaveLength(0);
  });

  it("accepts a filter that matches exactly 500 games", async () => {
    const created = await helpers.create({ filter: publishedIn(FULL_GROUP_YEAR) });

    expect(created.gameCount).toBe(500);
    expect(await context.db.select().from(shortlistGames)).toHaveLength(500);
  });
});

describe("listing shortlists", () => {
  it("lists Open, then Draft, then Past, and counts active games and participants", async () => {
    const later = await helpers.create(
      { filter: publishedIn(SMALL_GROUP_YEAR) },
      { name: "Open later", startDate: "2999-07-01", endDate: "2999-07-01" },
    );
    const sooner = await helpers.create(
      { filter: publishedIn(SMALL_GROUP_YEAR) },
      { name: "Open sooner", startDate: "2999-06-01", endDate: "2999-06-01" },
    );
    const draft = await helpers.create(
      { filter: publishedIn(SMALL_GROUP_YEAR) },
      { name: "Draft" },
    );
    const olderPast = await helpers.create(
      { filter: publishedIn(SMALL_GROUP_YEAR) },
      { name: "Older" },
    );
    const newerPast = await helpers.create(
      { filter: publishedIn(SMALL_GROUP_YEAR) },
      { name: "Newer" },
    );
    await helpers.open(later.id);
    await helpers.open(sooner.id);
    await helpers.makePast(olderPast.id);
    await context.db.execute(
      sql`update bg_shortlist.shortlists set status = 'open', start_date = '2001-01-01', end_date = '2001-01-02' where id = ${newerPast.id}::uuid`,
    );
    await helpers.joinAndMark(sooner.shareToken, "Sam", [ALPHA]);
    await helpers.joinAndMark(sooner.shareToken, "Robin", []);
    await organizer.delete(`/api/shortlists/${sooner.id}/games/${BRAVO}`);

    const response = await organizer.get("/api/shortlists");

    const body = await organizer.readJson<{
      shortlists: {
        id: string;
        name: string;
        phase: string;
        gameCount: number;
        participantCount: number;
        startDate: string;
        location: string | null;
      }[];
    }>(response);
    expect(body.shortlists.map((item) => `${item.phase}:${item.name}`)).toEqual([
      "open:Open sooner",
      "open:Open later",
      "draft:Draft",
      "past:Newer",
      "past:Older",
    ]);
    expect(body.shortlists[0]).toMatchObject({
      id: sooner.id,
      gameCount: 2,
      participantCount: 2,
      startDate: "2999-06-01",
    });
    expect(body.shortlists[2]?.id).toBe(draft.id);
  });

  it("returns an empty list when there is no shortlist", async () => {
    const response = await organizer.get("/api/shortlists");

    expect(await organizer.readJson(response)).toEqual({ shortlists: [] });
  });
});

describe("editing the details", () => {
  it("changes the name, the dates, the location and the note of a Draft", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });

    const response = await organizer.patch(`/api/shortlists/${created.id}`, {
      name: "  Saturday night ",
      startDate: "2999-06-01",
      endDate: "2999-06-03",
      location: "Home",
      note: "Doors at 6.",
    });

    expect(response.status).toBe(204);
    expect(await helpers.readDetail(created.id)).toMatchObject({
      name: "Saturday night",
      startDate: "2999-06-01",
      endDate: "2999-06-03",
      location: "Home",
      note: "Doors at 6.",
    });
  });

  it("clears the location and the note with null", async () => {
    const created = await helpers.create(
      { filter: publishedIn(SMALL_GROUP_YEAR) },
      { location: "Home", note: "Doors at 6." },
    );

    await organizer.patch(`/api/shortlists/${created.id}`, { location: null, note: null });

    const detail = await helpers.readDetail(created.id);
    expect(detail.location).toBeNull();
    expect(detail.note).toBeNull();
  });

  it("leaves the other fields as they are", async () => {
    const created = await helpers.create(
      { filter: publishedIn(SMALL_GROUP_YEAR) },
      { location: "Home" },
    );

    await organizer.patch(`/api/shortlists/${created.id}`, { name: "New name" });

    expect(await helpers.readDetail(created.id)).toMatchObject({
      name: "New name",
      location: "Home",
      startDate: "2999-05-01",
    });
  });

  it("edits an Open shortlist", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.open(created.id);

    const response = await organizer.patch(`/api/shortlists/${created.id}`, { name: "Renamed" });

    expect(response.status).toBe(204);
    expect((await helpers.readDetail(created.id)).name).toBe("Renamed");
  });

  it("makes an Open shortlist Past at once when the end date moves before today", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.open(created.id);

    const response = await organizer.patch(`/api/shortlists/${created.id}`, {
      startDate: "2000-01-01",
      endDate: "2000-01-02",
    });

    expect(response.status).toBe(204);
    expect((await helpers.readDetail(created.id)).phase).toBe("past");
  });

  it("refuses an end date before the start date, also when only one of them changes", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });

    const response = await organizer.patch(`/api/shortlists/${created.id}`, {
      endDate: "2999-04-01",
    });

    expect(response.status).toBe(400);
    expect((await helpers.readDetail(created.id)).endDate).toBe("2999-05-02");
  });

  it("refuses a request with no change", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });

    const response = await organizer.patch(`/api/shortlists/${created.id}`, {});

    expect(response.status).toBe(400);
  });

  it("refuses to edit a Past shortlist", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.makePast(created.id);

    const response = await organizer.patch(`/api/shortlists/${created.id}`, { name: "Renamed" });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({ error: "shortlist_past" });
    expect((await helpers.readDetail(created.id)).name).toBe("Friday game night");
  });

  it("answers 404 for a shortlist that does not exist", async () => {
    const response = await organizer.patch(`/api/shortlists/${NO_SUCH_ID}`, { name: "x" });

    expect(response.status).toBe(404);
  });
});

describe("opening a shortlist", () => {
  it("opens a Draft", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });

    const response = await organizer.post(`/api/shortlists/${created.id}/open`);

    expect(response.status).toBe(204);
    expect((await helpers.readDetail(created.id)).phase).toBe("open");
  });

  it("lets participants join after it opens", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.open(created.id);

    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA]);

    expect((await helpers.readDetail(created.id)).participants).toHaveLength(1);
  });

  it("refuses to open a shortlist twice", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.open(created.id);

    const response = await organizer.post(`/api/shortlists/${created.id}/open`);

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({ error: "already_open" });
  });

  it("refuses to open a Past shortlist", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.makePast(created.id);

    const response = await organizer.post(`/api/shortlists/${created.id}/open`);

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({ error: "shortlist_past" });
  });

  it("answers 404 for a shortlist that does not exist", async () => {
    const response = await organizer.post(`/api/shortlists/${NO_SUCH_ID}/open`);

    expect(response.status).toBe(404);
  });
});

describe("deleting a shortlist", () => {
  it("deletes a Draft", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });

    const response = await organizer.delete(`/api/shortlists/${created.id}`);

    expect(response.status).toBe(204);
    expect((await organizer.get(`/api/shortlists/${created.id}`)).status).toBe(404);
  });

  it("deletes an Open shortlist with its participants", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA]);

    const response = await organizer.delete(`/api/shortlists/${created.id}`);

    expect(response.status).toBe(204);
    const participantCount = await context.db.execute(
      sql`select count(*)::integer as total from bg_shortlist.participants`,
    );
    expect(participantCount[0]?.total).toBe(0);
  });

  it("deletes a Past shortlist", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.makePast(created.id);

    const response = await organizer.delete(`/api/shortlists/${created.id}`);

    expect(response.status).toBe(204);
  });

  it("answers 404 for a shortlist that does not exist", async () => {
    const response = await organizer.delete(`/api/shortlists/${NO_SUCH_ID}`);

    expect(response.status).toBe(404);
  });
});

describe("the details of a shortlist", () => {
  it("answers 404 for a shortlist that does not exist", async () => {
    const response = await organizer.get(`/api/shortlists/${NO_SUCH_ID}`);

    expect(response.status).toBe(404);
  });

  it("sorts by score, best first, then by name", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [CHARLIE, BRAVO]);
    await helpers.joinAndMark(created.shareToken, "Robin", [CHARLIE]);

    const detail = await helpers.readDetail(created.id);

    expect(detail.games.map((game) => [game.name, game.score])).toEqual([
      ["Charlie", 2],
      ["Bravo", 1],
      ["Alpha", 0],
    ]);
  });

  it("puts the game with fewer thumbs down first when two scores are equal", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
    await helpers.open(created.id);
    // Alpha: 2 up, 1 down (score 1). Bravo: 1 up, 0 down (score 1). Charlie: 0 (score 0).
    await helpers.joinAndVote(created.shareToken, "Sam", { [ALPHA]: 1, [BRAVO]: 1 });
    await helpers.joinAndVote(created.shareToken, "Robin", { [ALPHA]: 1 });
    await helpers.joinAndVote(created.shareToken, "Kim", { [ALPHA]: -1 });

    const best = await helpers.readDetail(created.id, "?sort=votes&dir=desc");
    const worst = await helpers.readDetail(created.id, "?sort=votes&dir=asc");

    expect(best.games.map((game) => game.name)).toEqual(["Bravo", "Alpha", "Charlie"]);
    expect(worst.games.map((game) => game.name)).toEqual(["Charlie", "Alpha", "Bravo"]);
  });

  it("sorts by the sorts of the games search, with missing values last in both directions", async () => {
    await context.db.execute(sql`update bgg.games set bgg_rating = null where bgg_id = ${BRAVO}`);
    await context.db.execute(sql`update bgg.games set bgg_rating = 7 where bgg_id = ${ALPHA}`);
    await context.db.execute(sql`update bgg.games set bgg_rating = 8 where bgg_id = ${CHARLIE}`);
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });

    const ascending = await helpers.readDetail(created.id, "?sort=bggRating&dir=asc");
    const descending = await helpers.readDetail(created.id, "?sort=bggRating&dir=desc");

    expect(ascending.games.map((game) => game.name)).toEqual(["Alpha", "Charlie", "Bravo"]);
    expect(descending.games.map((game) => game.name)).toEqual(["Charlie", "Alpha", "Bravo"]);
  });

  it("refuses a sort that does not exist", async () => {
    const created = await helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });

    const response = await organizer.get(`/api/shortlists/${created.id}?sort=luck`);

    expect(response.status).toBe(400);
  });
});

describe("deleting a saved filter that shortlists use", () => {
  it("is refused while a Draft shortlist uses the filter", async () => {
    const saved = await helpers.createSavedFilter("Small group", publishedIn(SMALL_GROUP_YEAR));
    const created = await helpers.create({ savedFilterId: saved.id });

    const response = await organizer.delete(`/api/filters/${saved.id}`);

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toMatchObject({
      error: "filter_in_use",
      usages: { shortlists: [{ id: created.id, phase: "draft" }] },
    });
  });

  it("is refused while an Open shortlist uses the filter", async () => {
    const saved = await helpers.createSavedFilter("Small group", publishedIn(SMALL_GROUP_YEAR));
    const created = await helpers.create({ savedFilterId: saved.id });
    await helpers.open(created.id);

    const response = await organizer.delete(`/api/filters/${saved.id}`);

    expect(response.status).toBe(409);
  });

  it("works after the shortlist is deleted", async () => {
    const saved = await helpers.createSavedFilter("Small group", publishedIn(SMALL_GROUP_YEAR));
    const created = await helpers.create({ savedFilterId: saved.id });
    await organizer.delete(`/api/shortlists/${created.id}`);

    const response = await organizer.delete(`/api/filters/${saved.id}`);

    expect(response.status).toBe(204);
  });

  it("works when the shortlist is Past, and the shortlist keeps its games", async () => {
    const saved = await helpers.createSavedFilter("Small group", publishedIn(SMALL_GROUP_YEAR));
    const created = await helpers.create({ savedFilterId: saved.id });
    await helpers.makePast(created.id);

    const response = await organizer.delete(`/api/filters/${saved.id}`);

    expect(response.status).toBe(204);
    const detail = await helpers.readDetail(created.id);
    expect(detail.sourceFilter).toBeNull();
    expect(detail.games).toHaveLength(3);
  });
});

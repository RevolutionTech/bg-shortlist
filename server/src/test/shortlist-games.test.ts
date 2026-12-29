import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { shortlistGames } from "../db/schema";
import { createOrganizerClient, type OrganizerClient } from "./organizer-client";
import {
  ALPHA,
  BRAVO,
  CHARLIE,
  DELTA,
  deleteTestGames,
  FULL_GROUP_YEAR,
  GAME_ID_START,
  insertGame,
  insertManyGames,
  publishedIn,
  SMALL_GROUP_YEAR,
  shortlistHelpers,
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
  await insertGame(context, { bggId: DELTA, name: "Delta", year: 9000 });
  await insertManyGames(context, {
    firstId: GAME_ID_START + 1000,
    count: 500,
    year: FULL_GROUP_YEAR,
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

async function createSmallShortlist() {
  return helpers.create({ filter: publishedIn(SMALL_GROUP_YEAR) });
}

describe("adding a game by hand", () => {
  it("adds a game that the filter does not match, marked as added by the organizer", async () => {
    const created = await createSmallShortlist();

    const response = await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: DELTA });

    expect(response.status).toBe(201);
    const detail = await helpers.readDetail(created.id, "?sort=name&dir=asc");
    expect(detail.games.map((game) => [game.bggId, game.addedBy])).toEqual([
      [ALPHA, "filter"],
      [BRAVO, "filter"],
      [CHARLIE, "filter"],
      [DELTA, "organizer"],
    ]);
  });

  it("works on an Open shortlist", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);

    const response = await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: DELTA });

    expect(response.status).toBe(201);
  });

  it("refuses a game that is already in the list", async () => {
    const created = await createSmallShortlist();

    const response = await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: ALPHA });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({ error: "already_in_shortlist" });
  });

  it("answers 404 for a game that BGG data does not have", async () => {
    const created = await createSmallShortlist();

    const response = await organizer.post(`/api/shortlists/${created.id}/games`, {
      bggId: GAME_ID_START + 999_000,
    });

    expect(response.status).toBe(404);
    expect(await organizer.readJson(response)).toEqual({ error: "game_not_found" });
  });

  it("answers 404 for a shortlist that does not exist", async () => {
    const response = await organizer.post(`/api/shortlists/${NO_SUCH_ID}/games`, { bggId: DELTA });

    expect(response.status).toBe(404);
  });

  it("refuses a body with no BGG ID", async () => {
    const created = await createSmallShortlist();

    const response = await organizer.post(`/api/shortlists/${created.id}/games`, {});

    expect(response.status).toBe(400);
  });

  it("refuses to add a game to a Past shortlist", async () => {
    const created = await createSmallShortlist();
    await helpers.makePast(created.id);

    const response = await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: DELTA });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({ error: "shortlist_past" });
    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, BRAVO, CHARLIE]);
  });

  it("refuses to add a game when the list already has 500 games", async () => {
    const created = await helpers.create({ filter: publishedIn(FULL_GROUP_YEAR) });

    const response = await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: DELTA });

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({
      error: "too_many_games",
      count: 500,
      limit: 500,
    });
  });

  it("adds a game to a list of 499 games", async () => {
    const created = await helpers.create({ filter: publishedIn(FULL_GROUP_YEAR) });
    await organizer.delete(`/api/shortlists/${created.id}/games/${GAME_ID_START + 1000}`);

    const response = await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: DELTA });

    expect(response.status).toBe(201);
  });
});

describe("removing a game", () => {
  it("takes the game out of the list but keeps its row", async () => {
    const created = await createSmallShortlist();

    const response = await organizer.delete(`/api/shortlists/${created.id}/games/${BRAVO}`);

    expect(response.status).toBe(204);
    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, CHARLIE]);
    const [row] = await context.db
      .select()
      .from(shortlistGames)
      .where(eq(shortlistGames.bggId, BRAVO));
    expect(row?.isActive).toBe(false);
  });

  it("answers 404 for a game that is not in the list", async () => {
    const created = await createSmallShortlist();

    const response = await organizer.delete(`/api/shortlists/${created.id}/games/${DELTA}`);

    expect(response.status).toBe(404);
  });

  it("answers 404 when the game was removed already", async () => {
    const created = await createSmallShortlist();
    await organizer.delete(`/api/shortlists/${created.id}/games/${BRAVO}`);

    const response = await organizer.delete(`/api/shortlists/${created.id}/games/${BRAVO}`);

    expect(response.status).toBe(404);
  });

  it("refuses to remove a game from a Past shortlist", async () => {
    const created = await createSmallShortlist();
    await helpers.makePast(created.id);

    const response = await organizer.delete(`/api/shortlists/${created.id}/games/${BRAVO}`);

    expect(response.status).toBe(409);
    expect(await organizer.readJson(response)).toEqual({ error: "shortlist_past" });
  });

  it("answers 404 for a game ID that is not a number", async () => {
    const created = await createSmallShortlist();

    const response = await organizer.delete(`/api/shortlists/${created.id}/games/abc`);

    expect(response.status).toBe(404);
  });
});

describe("POST /api/shortlists/:id/games/remove-without-votes", () => {
  const removeUnvoted = (id: string) =>
    organizer.post(`/api/shortlists/${id}/games/remove-without-votes`);

  it("removes the games with no vote, and keeps a game with only a thumbs down", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.joinAndVote(created.shareToken, "Sam", { [ALPHA]: 1, [BRAVO]: -1 });

    const response = await removeUnvoted(created.id);

    expect(response.status).toBe(200);
    const { removed } = await organizer.readJson<{ removed: number }>(response);
    expect(removed).toBe(created.gameCount - 2);
    expect(removed).toBeGreaterThan(0);
    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA, BRAVO]);
  });

  it("does not count the votes of another shortlist", async () => {
    const created = await createSmallShortlist();
    const other = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.open(other.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA]);
    await helpers.joinAndMark(other.shareToken, "Sam", [BRAVO]);

    await removeUnvoted(created.id);

    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA]);
    expect(await helpers.activeGameIds(other.id)).toHaveLength(other.gameCount);
  });

  it("keeps the games out of the next update from the filter", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA]);
    await removeUnvoted(created.id);

    await organizer.post(`/api/shortlists/${created.id}/update`);

    expect(await helpers.activeGameIds(created.id)).toEqual([ALPHA]);
  });

  it("refuses to change a Past shortlist", async () => {
    const created = await createSmallShortlist();
    await helpers.makePast(created.id);

    const response = await removeUnvoted(created.id);

    expect(response.status).toBe(409);
    expect(await helpers.activeGameIds(created.id)).toHaveLength(created.gameCount);
  });
});

describe("votes and voters", () => {
  it("shows the number of votes and the name and color of each voter", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA, BRAVO]);
    await helpers.joinAndMark(created.shareToken, "Robin", [ALPHA]);

    const detail = await helpers.readDetail(created.id);

    const alpha = detail.games.find((game) => game.bggId === ALPHA);
    expect(alpha?.upCount).toBe(2);
    expect(alpha?.upVoters.map((voter) => voter.name)).toEqual(["Sam", "Robin"]);
    expect(alpha?.upVoters.every((voter) => voter.color.length > 0)).toBe(true);
    const sam = detail.participants.find((participant) => participant.name === "Sam");
    expect(alpha?.upVoters[0]).toEqual({ participantId: sam?.id, name: "Sam", color: sam?.color });
    expect(detail.games.find((game) => game.bggId === CHARLIE)).toMatchObject({
      upCount: 0,
      downCount: 0,
      score: 0,
      upVoters: [],
      downVoters: [],
    });
  });

  it("shows the names and the number of thumbs down to the organizer", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.joinAndVote(created.shareToken, "Sam", { [ALPHA]: 1, [BRAVO]: -1 });
    await helpers.joinAndVote(created.shareToken, "Robin", { [BRAVO]: -1 });

    const detail = await helpers.readDetail(created.id);

    const bravo = detail.games.find((game) => game.bggId === BRAVO);
    expect(bravo).toMatchObject({ upCount: 0, downCount: 2, score: -2, upVoters: [] });
    expect(bravo?.downVoters.map((voter) => voter.name)).toEqual(["Sam", "Robin"]);
    expect(bravo?.downVoters.every((voter) => voter.color.length > 0)).toBe(true);
    expect(detail.games.find((game) => game.bggId === ALPHA)).toMatchObject({
      upCount: 1,
      downCount: 0,
      score: 1,
      downVoters: [],
    });
  });

  it("hides the marks of a game that left the list, and shows them when it returns", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA, BRAVO]);
    await organizer.delete(`/api/shortlists/${created.id}/games/${BRAVO}`);

    const whileRemoved = await helpers.readDetail(created.id);
    await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: BRAVO });
    const afterReturn = await helpers.readDetail(created.id);

    expect(whileRemoved.games.map((game) => game.bggId)).not.toContain(BRAVO);
    expect(afterReturn.games.find((game) => game.bggId === BRAVO)).toMatchObject({
      upCount: 1,
      addedBy: "organizer",
    });
    expect(afterReturn.games.find((game) => game.bggId === BRAVO)?.upVoters[0]?.name).toBe("Sam");
  });
});

describe("who has responded", () => {
  it("separates participants with a mark from participants with none", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA]);
    await helpers.joinAndMark(created.shareToken, "Robin", []);

    const detail = await helpers.readDetail(created.id);

    expect(detail.participants.map((p) => [p.name, p.responded])).toEqual([
      ["Sam", true],
      ["Robin", false],
    ]);
  });

  it("counts a participant who gave only thumbs down", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.joinAndVote(created.shareToken, "Sam", { [ALPHA]: -1 });

    const detail = await helpers.readDetail(created.id);

    expect(detail.participants.map((p) => [p.name, p.responded])).toEqual([["Sam", true]]);
  });

  it("does not count a mark on a game that left the list", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA]);
    await organizer.delete(`/api/shortlists/${created.id}/games/${ALPHA}`);

    const detail = await helpers.readDetail(created.id);

    expect(detail.participants.map((p) => [p.name, p.responded])).toEqual([["Sam", false]]);
  });

  it("counts a participant again when the game returns", async () => {
    const created = await createSmallShortlist();
    await helpers.open(created.id);
    await helpers.joinAndMark(created.shareToken, "Sam", [ALPHA]);
    await organizer.delete(`/api/shortlists/${created.id}/games/${ALPHA}`);
    await organizer.post(`/api/shortlists/${created.id}/games`, { bggId: ALPHA });

    const detail = await helpers.readDetail(created.id);

    expect(detail.participants.map((p) => [p.name, p.responded])).toEqual([["Sam", true]]);
  });
});

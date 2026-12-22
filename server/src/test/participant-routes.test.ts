import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asAnon } from "../db/roles";
import { participants, shortlistGames, votes } from "../db/schema";
import { postgresErrorCodeOf } from "./postgres-error";
import {
  AZUL,
  CARCASSONNE,
  CATAN,
  createTestContext,
  LONG_PAST_DATE,
  newDeviceToken,
  readParticipant,
  readVisibleShortlist,
  type TestContext,
} from "./test-context";

let context: TestContext;

beforeAll(async () => {
  context = await createTestContext();
});
afterAll(async () => {
  await context.close();
});
beforeEach(async () => {
  await context.clearShortlistData();
});

async function countRows(table: typeof participants | typeof votes) {
  const rows = await context.db.select().from(table);
  return rows.length;
}

describe("GET /api/share/:shareToken", () => {
  it("answers 404 for an unknown share token", async () => {
    const response = await context.request("/api/share/doesnotexist");
    expect(response.status).toBe(404);
  });

  it("returns only the status and name of a Draft shortlist", async () => {
    const shortlist = await context.seedShortlist({ status: "draft" });
    const response = await context.request(`/api/share/${shortlist.shareToken}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "draft", name: "Friday game night" });
  });

  it("returns the shortlist, its active games with game details, and no participants yet", async () => {
    const shortlist = await context.seedShortlist({
      games: [{ bggId: CATAN }, { bggId: AZUL, isActive: false }],
    });
    const response = await context.request(`/api/share/${shortlist.shareToken}`);
    expect(response.status).toBe(200);
    const view = await readVisibleShortlist(response);
    expect(view).toMatchObject({
      status: "open",
      name: "Friday game night",
      start_date: "2000-01-01",
      end_date: "2999-12-31",
      location: null,
      note: null,
      participants: [],
      me: null,
    });
    expect(view.games).toEqual([
      {
        bgg_id: CATAN,
        name: "Catan",
        year_published: 1995,
        min_players: 3,
        max_players: 4,
        min_playtime_minutes: 60,
        max_playtime_minutes: 120,
        image_url: "https://example.test/images/catan.jpg",
        bgg_rating: 7.1,
        bgg_rank: 450,
        weight: 2.3,
        my_rating: null,
        play_count: 0,
        last_played_on: null,
        acquisition_date: null,
        up_count: 0,
        down_count: 0,
        up_voters: [],
        my_vote: null,
      },
    ]);
  });

  it("returns the organizer's private sort values of each game", async () => {
    // Fixture game 900501: rated 9 by the organizer, added on 2020-01-01, played 2 + 1 times.
    const shortlist = await context.seedShortlist({ games: [{ bggId: 900501 }] });

    const view = await readVisibleShortlist(
      await context.request(`/api/share/${shortlist.shareToken}`),
    );

    expect(view.games[0]).toMatchObject({
      bgg_id: 900501,
      my_rating: 9,
      play_count: 3,
      last_played_on: "2023-03-03",
      acquisition_date: "2020-01-01",
    });
  });

  it("reports an Open shortlist whose end date has passed as past", async () => {
    const shortlist = await context.seedShortlist({ endDate: LONG_PAST_DATE });
    const response = await context.request(`/api/share/${shortlist.shareToken}`);
    expect(((await response.json()) as { status: string }).status).toBe("past");
  });

  it("never returns device tokens", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "POST",
      deviceToken,
      body: { name: "Sam" },
    });

    const response = await context.request(`/api/share/${shortlist.shareToken}`, {
      deviceToken,
    });
    const text = await response.text();
    expect(text).not.toContain(deviceToken);
    expect(text).not.toContain("device_token");
    const view = JSON.parse(text);
    expect(Object.keys(view.participants[0]).sort()).toEqual(["color", "id", "name"]);
    expect(Object.keys(view.me).sort()).toEqual(["color", "id", "name"]);
  });

  it("returns the participant of the calling device as me, and nobody for another device", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "POST",
      deviceToken,
      body: { name: "Sam" },
    });

    const mine = await readVisibleShortlist(
      await context.request(`/api/share/${shortlist.shareToken}`, { deviceToken }),
    );
    const theirs = await readVisibleShortlist(
      await context.request(`/api/share/${shortlist.shareToken}`, {
        deviceToken: newDeviceToken(),
      }),
    );

    expect(mine.me).toMatchObject({ name: "Sam" });
    expect(theirs.me).toBeNull();
    expect(theirs.participants).toHaveLength(1);
  });

  it("hides the votes on an inactive game, and shows them again when the game is active again", async () => {
    const shortlist = await context.seedShortlist({ games: [{ bggId: CATAN }, { bggId: AZUL }] });
    const sam = await context.seedParticipant(shortlist.id, { name: "Sam", color: "red" });
    const robin = await context.seedParticipant(shortlist.id, { name: "Robin", color: "blue" });
    await context.seedVote(sam.id, CATAN, 1);
    await context.seedVote(sam.id, AZUL, 1);
    await context.seedVote(robin.id, AZUL, -1);
    const withBothGames = [
      [AZUL, 1, 1],
      [CATAN, 1, 0],
    ].sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
    const readCounts = async () => {
      const view = await readVisibleShortlist(
        await context.request(`/api/share/${shortlist.shareToken}`),
      );
      return view.games
        .map((game) => [game.bgg_id, game.up_count, game.down_count])
        .sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
    };
    expect(await readCounts()).toEqual(withBothGames);

    await context.db
      .update(shortlistGames)
      .set({ isActive: false })
      .where(eq(shortlistGames.bggId, AZUL));
    expect(await readCounts()).toEqual([[CATAN, 1, 0]]);

    await context.db
      .update(shortlistGames)
      .set({ isActive: true })
      .where(eq(shortlistGames.bggId, AZUL));
    expect(await readCounts()).toEqual(withBothGames);
  });

  it("returns the counts, the thumbs-up voters and the vote of the calling device", async () => {
    const shortlist = await context.seedShortlist({ games: [{ bggId: CATAN }, { bggId: AZUL }] });
    const sam = await context.seedParticipant(shortlist.id, { name: "Sam", color: "red" });
    const robin = await context.seedParticipant(shortlist.id, {
      name: "Robin",
      color: "blue",
      deviceToken: newDeviceToken(),
    });
    const kim = await context.seedParticipant(shortlist.id, { name: "Kim", color: "green" });
    await context.seedVote(sam.id, CATAN, 1);
    await context.seedVote(robin.id, CATAN, 1);
    await context.seedVote(kim.id, CATAN, -1);
    await context.seedVote(robin.id, AZUL, -1);

    const view = await readVisibleShortlist(
      await context.request(`/api/share/${shortlist.shareToken}`, {
        deviceToken: robin.deviceToken,
      }),
    );

    const catan = view.games.find((game) => game.bgg_id === CATAN);
    const azul = view.games.find((game) => game.bgg_id === AZUL);
    expect(catan).toMatchObject({ up_count: 2, down_count: 1, my_vote: 1 });
    expect(catan?.up_voters.map((voter) => voter.name)).toEqual(["Sam", "Robin"]);
    expect(azul).toMatchObject({ up_count: 0, down_count: 1, my_vote: -1, up_voters: [] });
  });

  it("never names a participant who gave a thumbs down", async () => {
    const shortlist = await context.seedShortlist({ games: [{ bggId: CATAN }] });
    const kim = await context.seedParticipant(shortlist.id, {
      name: "Kim",
      color: "green",
      deviceToken: newDeviceToken(),
    });
    await context.seedVote(kim.id, CATAN, -1);
    const raw = await context.db.execute<{ result: unknown }>(
      sql`select bg_shortlist_api.get_shortlist(${shortlist.shareToken}, ${kim.deviceToken}::text) as result`,
    );
    const result = raw[0]?.result;
    const view = (typeof result === "string" ? JSON.parse(result) : result) as {
      games: Record<string, unknown>[];
    };
    const game = view.games[0];

    expect(game).toMatchObject({ down_count: 1, up_voters: [], my_vote: -1 });
    expect(Object.keys(game ?? {}).filter((key) => key.includes("down"))).toEqual(["down_count"]);
    expect(JSON.stringify(game)).not.toContain(kim.id);
  });

  it("answers 400 for a device token that is too short", async () => {
    const shortlist = await context.seedShortlist();
    const response = await context.request(`/api/share/${shortlist.shareToken}`, {
      deviceToken: "short",
    });
    expect(response.status).toBe(400);
  });
});

describe("POST /api/share/:shareToken/participant", () => {
  it("joins an Open shortlist and trims the name", async () => {
    const shortlist = await context.seedShortlist();
    const response = await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "POST",
      deviceToken: newDeviceToken(),
      body: { name: "  Sam  " },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ name: "Sam" });
  });

  it("answers 404 and creates nobody for an unknown share token", async () => {
    await context.seedShortlist();
    const response = await context.request("/api/share/doesnotexist/participant", {
      method: "POST",
      deviceToken: newDeviceToken(),
      body: { name: "Sam" },
    });
    expect(response.status).toBe(404);
    expect(await countRows(participants)).toBe(0);
  });

  it("refuses a join on a Draft shortlist", async () => {
    const shortlist = await context.seedShortlist({ status: "draft" });
    const response = await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "POST",
      deviceToken: newDeviceToken(),
      body: { name: "Sam" },
    });
    expect(response.status).toBe(404);
    expect(await countRows(participants)).toBe(0);
  });

  it("refuses a join on a Past shortlist", async () => {
    const shortlist = await context.seedShortlist({ endDate: LONG_PAST_DATE });
    const response = await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "POST",
      deviceToken: newDeviceToken(),
      body: { name: "Sam" },
    });
    expect(response.status).toBe(404);
    expect(await countRows(participants)).toBe(0);
  });

  it("answers 400 for an empty name", async () => {
    const shortlist = await context.seedShortlist();
    const response = await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "POST",
      deviceToken: newDeviceToken(),
      body: { name: "   " },
    });
    expect(response.status).toBe(400);
  });

  it("answers 400 for a name of 41 characters, and accepts 40", async () => {
    const shortlist = await context.seedShortlist();
    const join = (name: string) =>
      context.request(`/api/share/${shortlist.shareToken}/participant`, {
        method: "POST",
        deviceToken: newDeviceToken(),
        body: { name },
      });
    expect((await join("a".repeat(41))).status).toBe(400);
    expect((await join("a".repeat(40))).status).toBe(200);
  });

  it("answers 400 without a device token", async () => {
    const shortlist = await context.seedShortlist();
    const response = await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "POST",
      body: { name: "Sam" },
    });
    expect(response.status).toBe(400);
  });
});

describe("PATCH /api/share/:shareToken/participant", () => {
  it("renames the participant and keeps the color", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    const joined = await readParticipant(
      await context.request(`/api/share/${shortlist.shareToken}/participant`, {
        method: "POST",
        deviceToken,
        body: { name: "Sam" },
      }),
    );

    const response = await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "PATCH",
      deviceToken,
      body: { name: "Samantha" },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: joined.id, name: "Samantha", color: joined.color });
  });

  it("changes nothing for a wrong device token", async () => {
    const shortlist = await context.seedShortlist();
    await context.seedParticipant(shortlist.id, { name: "Sam", color: "red" });

    const response = await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "PATCH",
      deviceToken: newDeviceToken(),
      body: { name: "Intruder" },
    });

    expect(response.status).toBe(404);
    const rows = await context.db.select().from(participants);
    expect(rows.map((row) => row.name)).toEqual(["Sam"]);
  });

  it("changes nothing for an unknown share token", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await context.seedParticipant(shortlist.id, { name: "Sam", color: "red", deviceToken });

    const response = await context.request("/api/share/doesnotexist/participant", {
      method: "PATCH",
      deviceToken,
      body: { name: "Samantha" },
    });

    expect(response.status).toBe(404);
    const rows = await context.db.select().from(participants);
    expect(rows.map((row) => row.name)).toEqual(["Sam"]);
  });

  it("changes nothing on a Past shortlist", async () => {
    const shortlist = await context.seedShortlist({ endDate: LONG_PAST_DATE });
    const deviceToken = newDeviceToken();
    await context.seedParticipant(shortlist.id, { name: "Sam", color: "red", deviceToken });

    const response = await context.request(`/api/share/${shortlist.shareToken}/participant`, {
      method: "PATCH",
      deviceToken,
      body: { name: "Samantha" },
    });

    expect(response.status).toBe(404);
    const rows = await context.db.select().from(participants);
    expect(rows.map((row) => row.name)).toEqual(["Sam"]);
  });
});

describe("PUT /api/share/:shareToken/games/:bggId/vote", () => {
  async function joinAs(shareToken: string, deviceToken: string) {
    await context.request(`/api/share/${shareToken}/participant`, {
      method: "POST",
      deviceToken,
      body: { name: "Sam" },
    });
  }

  function putVote(shareToken: string, bggId: number, deviceToken: string, vote: 1 | -1 | null) {
    return context.request(`/api/share/${shareToken}/games/${bggId}/vote`, {
      method: "PUT",
      deviceToken,
      body: { vote },
    });
  }

  async function readVoteValues() {
    const rows = await context.db.select().from(votes);
    return rows.map((row) => [row.bggId, row.vote]);
  }

  it("stores a thumbs up, and giving it again changes nothing more", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const first = await putVote(shortlist.shareToken, CATAN, deviceToken, 1);
    const second = await putVote(shortlist.shareToken, CATAN, deviceToken, 1);

    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ vote: 1 });
    expect(second.status).toBe(200);
    expect(await readVoteValues()).toEqual([[CATAN, 1]]);
  });

  it("stores a thumbs down", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const response = await putVote(shortlist.shareToken, CATAN, deviceToken, -1);

    expect(response.status).toBe(200);
    expect(await readVoteValues()).toEqual([[CATAN, -1]]);
  });

  it("switches a thumbs up to a thumbs down and back", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);
    await putVote(shortlist.shareToken, CATAN, deviceToken, 1);

    await putVote(shortlist.shareToken, CATAN, deviceToken, -1);
    expect(await readVoteValues()).toEqual([[CATAN, -1]]);

    await putVote(shortlist.shareToken, CATAN, deviceToken, 1);
    expect(await readVoteValues()).toEqual([[CATAN, 1]]);
  });

  it("clears a vote with null, and clearing it again is fine", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);
    await putVote(shortlist.shareToken, CATAN, deviceToken, -1);

    const first = await putVote(shortlist.shareToken, CATAN, deviceToken, null);
    const second = await putVote(shortlist.shareToken, CATAN, deviceToken, null);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await countRows(votes)).toBe(0);
  });

  it("changes nothing for a wrong device token", async () => {
    const shortlist = await context.seedShortlist();
    await joinAs(shortlist.shareToken, newDeviceToken());

    const response = await putVote(shortlist.shareToken, CATAN, newDeviceToken(), 1);

    expect(response.status).toBe(404);
    expect(await countRows(votes)).toBe(0);
  });

  it("does not let another device change or clear a vote", async () => {
    const shortlist = await context.seedShortlist();
    const owner = await context.seedParticipant(shortlist.id, { name: "Sam", color: "red" });
    await context.seedVote(owner.id, CATAN, 1);
    const otherDevice = newDeviceToken();
    await joinAs(shortlist.shareToken, otherDevice);

    await putVote(shortlist.shareToken, CATAN, otherDevice, null);
    await putVote(shortlist.shareToken, CATAN, otherDevice, -1);

    const rows = await context.db.select().from(votes);
    expect(rows.map((row) => [row.participantId, row.vote])).toEqual(
      expect.arrayContaining([[owner.id, 1]]),
    );
    expect(rows.filter((row) => row.participantId === owner.id)).toHaveLength(1);
  });

  it("changes nothing for an unknown share token", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const response = await putVote("doesnotexist", CATAN, deviceToken, 1);

    expect(response.status).toBe(404);
    expect(await countRows(votes)).toBe(0);
  });

  it("refuses a change on a Past shortlist and keeps the old vote", async () => {
    const shortlist = await context.seedShortlist({ endDate: LONG_PAST_DATE });
    const deviceToken = newDeviceToken();
    const participant = await context.seedParticipant(shortlist.id, {
      name: "Sam",
      color: "red",
      deviceToken,
    });
    await context.seedVote(participant.id, CATAN, 1);

    const added = await putVote(shortlist.shareToken, CARCASSONNE, deviceToken, -1);
    const switched = await putVote(shortlist.shareToken, CATAN, deviceToken, -1);
    const cleared = await putVote(shortlist.shareToken, CATAN, deviceToken, null);

    expect(added.status).toBe(404);
    expect(switched.status).toBe(404);
    expect(cleared.status).toBe(404);
    expect(await readVoteValues()).toEqual([[CATAN, 1]]);
  });

  it("refuses a vote on a Draft shortlist", async () => {
    const shortlist = await context.seedShortlist({ status: "draft" });
    const deviceToken = newDeviceToken();
    await context.seedParticipant(shortlist.id, { name: "Sam", color: "red", deviceToken });

    const response = await putVote(shortlist.shareToken, CATAN, deviceToken, 1);

    expect(response.status).toBe(404);
    expect(await countRows(votes)).toBe(0);
  });

  it("refuses a vote on an inactive game", async () => {
    const shortlist = await context.seedShortlist({
      games: [{ bggId: CATAN }, { bggId: AZUL, isActive: false }],
    });
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const response = await putVote(shortlist.shareToken, AZUL, deviceToken, 1);

    expect(response.status).toBe(404);
    expect(await countRows(votes)).toBe(0);
  });

  it("refuses a vote on a game that is not on the shortlist", async () => {
    const shortlist = await context.seedShortlist({ games: [{ bggId: CATAN }] });
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const response = await putVote(shortlist.shareToken, AZUL, deviceToken, 1);

    expect(response.status).toBe(404);
    expect(await countRows(votes)).toBe(0);
  });

  for (const [label, vote] of [
    ["a string", "up"],
    ["0", 0],
    ["2", 2],
    ["a missing vote", undefined],
  ] as const) {
    it(`answers 400 when the vote is ${label}`, async () => {
      const shortlist = await context.seedShortlist();
      const deviceToken = newDeviceToken();
      await joinAs(shortlist.shareToken, deviceToken);

      const response = await context.request(
        `/api/share/${shortlist.shareToken}/games/${CATAN}/vote`,
        { method: "PUT", deviceToken, body: { vote } },
      );

      expect(response.status).toBe(400);
      expect(await countRows(votes)).toBe(0);
    });
  }

  it("rejects an invalid vote in the database function", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const code = await postgresErrorCodeOf(() =>
      asAnon(context.db, (tx) =>
        tx.execute(
          sql`select bg_shortlist_api.set_vote(${shortlist.shareToken}, ${deviceToken}, ${CATAN}::integer, 5::smallint)`,
        ),
      ),
    );

    expect(code).toBe("22023");
    expect(await countRows(votes)).toBe(0);
  });
});

describe("the database", () => {
  it("keeps only the participants of the shortlist that the token names", async () => {
    const first = await context.seedShortlist();
    const second = await context.seedShortlist();
    await context.seedParticipant(first.id, { name: "Sam", color: "red" });

    const response = await context.request(`/api/share/${second.shareToken}`);
    const view = (await response.json()) as { participants: unknown[] };

    expect(view.participants).toEqual([]);
    const total = await context.db.execute<{ count: number }>(
      sql`select count(*)::int as count from bg_shortlist.participants`,
    );
    expect(total[0]?.count).toBe(1);
  });
});

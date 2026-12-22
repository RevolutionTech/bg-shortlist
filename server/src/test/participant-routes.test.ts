import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { interests, participants, shortlistGames } from "../db/schema";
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

async function countRows(table: typeof participants | typeof interests) {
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
      interests: [],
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

  it("hides interests in an inactive game, and shows them again when the game is active again", async () => {
    const shortlist = await context.seedShortlist({ games: [{ bggId: CATAN }, { bggId: AZUL }] });
    const participant = await context.seedParticipant(shortlist.id, { name: "Sam", color: "red" });
    await context.seedInterest(participant.id, CATAN);
    await context.seedInterest(participant.id, AZUL);
    const readInterestGameIds = async () => {
      const response = await context.request(`/api/share/${shortlist.shareToken}`);
      const view = (await response.json()) as { interests: { bgg_id: number }[] };
      return view.interests.map((interest) => interest.bgg_id).sort();
    };
    expect(await readInterestGameIds()).toEqual([AZUL, CATAN].sort());

    await context.db
      .update(shortlistGames)
      .set({ isActive: false })
      .where(eq(shortlistGames.bggId, AZUL));
    expect(await readInterestGameIds()).toEqual([CATAN]);

    await context.db
      .update(shortlistGames)
      .set({ isActive: true })
      .where(eq(shortlistGames.bggId, AZUL));
    expect(await readInterestGameIds()).toEqual([AZUL, CATAN].sort());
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

describe("PUT /api/share/:shareToken/interests/:bggId", () => {
  async function joinAs(shareToken: string, deviceToken: string) {
    await context.request(`/api/share/${shareToken}/participant`, {
      method: "POST",
      deviceToken,
      body: { name: "Sam" },
    });
  }

  function putInterest(
    shareToken: string,
    bggId: number,
    deviceToken: string,
    interested: boolean,
  ) {
    return context.request(`/api/share/${shareToken}/interests/${bggId}`, {
      method: "PUT",
      deviceToken,
      body: { interested },
    });
  }

  it("adds an interest, and adding it again changes nothing more", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const first = await putInterest(shortlist.shareToken, CATAN, deviceToken, true);
    const second = await putInterest(shortlist.shareToken, CATAN, deviceToken, true);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await countRows(interests)).toBe(1);
  });

  it("removes an interest, and removing it again is fine", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);
    await putInterest(shortlist.shareToken, CATAN, deviceToken, true);

    const first = await putInterest(shortlist.shareToken, CATAN, deviceToken, false);
    const second = await putInterest(shortlist.shareToken, CATAN, deviceToken, false);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await countRows(interests)).toBe(0);
  });

  it("changes nothing for a wrong device token", async () => {
    const shortlist = await context.seedShortlist();
    await joinAs(shortlist.shareToken, newDeviceToken());

    const response = await putInterest(shortlist.shareToken, CATAN, newDeviceToken(), true);

    expect(response.status).toBe(404);
    expect(await countRows(interests)).toBe(0);
  });

  it("does not let another device remove an interest", async () => {
    const shortlist = await context.seedShortlist();
    const owner = await context.seedParticipant(shortlist.id, { name: "Sam", color: "red" });
    await context.seedInterest(owner.id, CATAN);
    const otherDevice = newDeviceToken();
    await joinAs(shortlist.shareToken, otherDevice);

    await putInterest(shortlist.shareToken, CATAN, otherDevice, false);

    expect(await countRows(interests)).toBe(1);
  });

  it("changes nothing for an unknown share token", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const response = await putInterest("doesnotexist", CATAN, deviceToken, true);

    expect(response.status).toBe(404);
    expect(await countRows(interests)).toBe(0);
  });

  it("refuses a change on a Past shortlist and keeps the old interest", async () => {
    const shortlist = await context.seedShortlist({ endDate: LONG_PAST_DATE });
    const deviceToken = newDeviceToken();
    const participant = await context.seedParticipant(shortlist.id, {
      name: "Sam",
      color: "red",
      deviceToken,
    });
    await context.seedInterest(participant.id, CATAN);

    const added = await putInterest(shortlist.shareToken, CARCASSONNE, deviceToken, true);
    const removed = await putInterest(shortlist.shareToken, CATAN, deviceToken, false);

    expect(added.status).toBe(404);
    expect(removed.status).toBe(404);
    const rows = await context.db.select().from(interests);
    expect(rows.map((row) => row.bggId)).toEqual([CATAN]);
  });

  it("refuses an interest in an inactive game", async () => {
    const shortlist = await context.seedShortlist({
      games: [{ bggId: CATAN }, { bggId: AZUL, isActive: false }],
    });
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const response = await putInterest(shortlist.shareToken, AZUL, deviceToken, true);

    expect(response.status).toBe(404);
    expect(await countRows(interests)).toBe(0);
  });

  it("refuses an interest in a game that is not on the shortlist", async () => {
    const shortlist = await context.seedShortlist({ games: [{ bggId: CATAN }] });
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const response = await putInterest(shortlist.shareToken, AZUL, deviceToken, true);

    expect(response.status).toBe(404);
    expect(await countRows(interests)).toBe(0);
  });

  it("answers 400 when interested is not a boolean", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();
    await joinAs(shortlist.shareToken, deviceToken);

    const response = await context.request(
      `/api/share/${shortlist.shareToken}/interests/${CATAN}`,
      { method: "PUT", deviceToken, body: { interested: "yes" } },
    );

    expect(response.status).toBe(400);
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

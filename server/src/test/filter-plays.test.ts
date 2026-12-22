import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { CriterionNode } from "../filters/definition";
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

// Plays of LucasConnors in the fixtures (game: quantity, location, players, date):
//   900401: 1 at Home, 2 players, 01-01    900405: none
//   900402: 3 at Home, 4 players, 01-02    900406: 4 at Home, but by another user
//   900403: 2 at Home, 4 players, 01-03    900407: 2 at Home, 4 players, 01-07
//           1 at Cafe, 2 players, 01-04            3 at Home, 5 players, 01-08
//   900404: 1 at Cafe, 3 players, 01-05    900408: 2 with no location, players or date
// All dates are in 2023.
type PlayCountFilter = Omit<Extract<CriterionNode, { criterion: "playCount" }>, "kind" | "not">;

const countedBy = (fields: Omit<PlayCountFilter, "criterion">, not = false) =>
  organizer.matchingIds(
    filterOf(criterion({ criterion: "playCount", ...fields }, { not })),
    900401,
    900408,
  );

const played = { type: "played" } as const;

describe("play count", () => {
  it("adds up the quantity of all plays of a game", async () => {
    expect(await countedBy({ match: { type: "equals", count: 3 } })).toEqual([900402, 900403]);
  });

  it("matches games played at least a number of times", async () => {
    expect(await countedBy({ match: { type: "atLeast", count: 3 } })).toEqual([
      900402, 900403, 900407,
    ]);
  });

  it("matches games played at most a number of times, and treats no plays as zero", async () => {
    expect(await countedBy({ match: { type: "atMost", count: 1 } })).toEqual([
      900401, 900404, 900405, 900406,
    ]);
  });

  it("matches both ends of a range", async () => {
    expect(await countedBy({ match: { type: "between", from: 2, to: 3 } })).toEqual([
      900402, 900403, 900408,
    ]);
  });

  it("matches games with zero plays", async () => {
    expect(await countedBy({ match: { type: "equals", count: 0 } })).toEqual([900405, 900406]);
  });

  it("matches played games", async () => {
    expect(await countedBy({ match: played })).toEqual([
      900401, 900402, 900403, 900404, 900407, 900408,
    ]);
  });

  it("matches games that were never played, and ignores plays of other users", async () => {
    expect(await countedBy({ match: { type: "notPlayed" } })).toEqual([900405, 900406]);
  });

  it("matches played games when notPlayed is negated", async () => {
    expect(await countedBy({ match: { type: "notPlayed" } }, true)).toEqual([
      900401, 900402, 900403, 900404, 900407, 900408,
    ]);
  });
});

describe("play count with a location", () => {
  const home = { type: "isOneOf" as const, values: ["Home"] };

  it("counts only the plays at the location", async () => {
    expect(await countedBy({ match: { type: "equals", count: 2 }, location: home })).toEqual([
      900403,
    ]);
  });

  it("matches games played at the location", async () => {
    expect(await countedBy({ match: played, location: home })).toEqual([
      900401, 900402, 900403, 900407,
    ]);
    expect(
      await countedBy({ match: played, location: { type: "isOneOf", values: ["Cafe"] } }),
    ).toEqual([900403, 900404]);
  });

  it("counts the plays at any of several locations", async () => {
    expect(
      await countedBy({
        match: { type: "equals", count: 3 },
        location: { type: "isOneOf", values: ["Home", "Cafe"] },
      }),
    ).toEqual([900402, 900403]);
  });

  it("matches games never played at the location, even when played elsewhere", async () => {
    expect(
      await countedBy({
        match: { type: "notPlayed" },
        location: { type: "isOneOf", values: ["Cafe"] },
      }),
    ).toEqual([900401, 900402, 900405, 900406, 900407, 900408]);
  });

  it("compares the location exactly", async () => {
    expect(
      await countedBy({ match: played, location: { type: "isOneOf", values: ["home"] } }),
    ).toEqual([]);
  });
});

describe("play count with a date range", () => {
  it("counts only the plays on or after the from date", async () => {
    expect(await countedBy({ match: played, playedOn: { from: "2023-01-04" } })).toEqual([
      900403, 900404, 900407,
    ]);
  });

  it("counts only the plays on or before the to date", async () => {
    expect(await countedBy({ match: played, playedOn: { to: "2023-01-02" } })).toEqual([
      900401, 900402,
    ]);
  });

  it("includes both days of a range", async () => {
    expect(
      await countedBy({ match: played, playedOn: { from: "2023-01-03", to: "2023-01-05" } }),
    ).toEqual([900403, 900404]);
  });

  it("does not count a play with no date", async () => {
    expect(await countedBy({ match: played })).toContain(900408);
    expect(await countedBy({ match: played, playedOn: { from: "2000-01-01" } })).not.toContain(
      900408,
    );
  });
});

describe("play count in the last days", () => {
  const FIRST_PLAY_ID = 990_001;
  const LAST_PLAY_ID = 990_004;

  // Game 900405 has no plays in the fixtures. The dates are relative to today in the time zone
  // of the settings, which is what the filter uses.
  async function addPlayDaysAgo(playId: number, daysAgo: number | null) {
    await context.db.execute(sql`
      insert into bgg.plays (play_id, username, bgg_id, played_on, quantity)
      select ${playId}, s.bgg_username, 900405,
        case when ${daysAgo}::integer is null then null
          else (now() at time zone s.time_zone)::date - ${daysAgo}::integer end,
        1
      from bg_shortlist.settings s`);
  }

  afterEach(async () => {
    await context.db.execute(
      sql`delete from bgg.plays where play_id between ${FIRST_PLAY_ID} and ${LAST_PLAY_ID}`,
    );
  });

  it("counts only the plays in the last days, and not older plays or plays with no date", async () => {
    await addPlayDaysAgo(990_001, 10);
    await addPlayDaysAgo(990_002, 40);
    await addPlayDaysAgo(990_003, null);

    expect(await countedBy({ match: played, playedOn: { type: "last", days: 30 } })).toEqual([
      900405,
    ]);
    expect(await countedBy({ match: played, playedOn: { type: "last", days: 7 } })).toEqual([]);
    expect(
      await countedBy({
        match: { type: "equals", count: 1 },
        playedOn: { type: "last", days: 30 },
      }),
    ).toContain(900405);
    expect(
      await countedBy({
        match: { type: "equals", count: 2 },
        playedOn: { type: "last", days: 60 },
      }),
    ).toContain(900405);
  });

  it("counts today as the first day and the day N days ago as outside the period", async () => {
    await addPlayDaysAgo(990_001, 0);
    await addPlayDaysAgo(990_002, 30);

    expect(await countedBy({ match: played, playedOn: { type: "last", days: 30 } })).toEqual([
      900405,
    ]);
    expect(
      await countedBy({
        match: { type: "equals", count: 1 },
        playedOn: { type: "last", days: 30 },
      }),
    ).toContain(900405);
    expect(
      await countedBy({
        match: { type: "equals", count: 2 },
        playedOn: { type: "last", days: 31 },
      }),
    ).toContain(900405);
  });

  it("does not count a play in the future", async () => {
    await addPlayDaysAgo(990_001, -3);

    expect(await countedBy({ match: played, playedOn: { type: "last", days: 30 } })).toEqual([]);
  });
});

describe("play count with a player count", () => {
  it("counts only the plays with exactly that many players", async () => {
    expect(await countedBy({ match: played, players: { type: "equals", players: 4 } })).toEqual([
      900402, 900403, 900407,
    ]);
  });

  it("counts only the plays with at least that many players", async () => {
    expect(await countedBy({ match: played, players: { type: "atLeast", players: 5 } })).toEqual([
      900407,
    ]);
  });

  it("counts only the plays with at most that many players", async () => {
    expect(await countedBy({ match: played, players: { type: "atMost", players: 2 } })).toEqual([
      900401, 900403,
    ]);
  });

  it("counts only the plays with a player count in a range", async () => {
    expect(
      await countedBy({ match: played, players: { type: "between", from: 3, to: 4 } }),
    ).toEqual([900402, 900403, 900404, 900407]);
  });

  it("does not count a play with no player count", async () => {
    expect(
      await countedBy({ match: played, players: { type: "atLeast", players: 1 } }),
    ).not.toContain(900408);
  });
});

describe("play count with several subfilters", () => {
  it("counts only the plays that pass all of them", async () => {
    const home = { type: "isOneOf" as const, values: ["Home"] };
    expect(
      await countedBy({
        match: { type: "equals", count: 5 },
        location: home,
        players: { type: "atLeast", players: 4 },
        playedOn: { from: "2023-01-04" },
      }),
    ).toEqual([900407]);
    expect(
      await countedBy({
        match: played,
        location: { type: "isOneOf", values: ["Cafe"] },
        players: { type: "equals", players: 2 },
        playedOn: { from: "2023-01-05" },
      }),
    ).toEqual([]);
  });

  it("matches games never played at that many players", async () => {
    expect(
      await countedBy({
        match: { type: "notPlayed" },
        players: { type: "equals", players: 4 },
      }),
    ).toEqual([900401, 900404, 900405, 900406, 900408]);
  });

  it("negates a play count with subfilters", async () => {
    expect(
      await countedBy({ match: played, players: { type: "equals", players: 4 } }, true),
    ).toEqual([900401, 900404, 900405, 900406, 900408]);
  });
});

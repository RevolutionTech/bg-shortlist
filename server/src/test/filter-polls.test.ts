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

// The fixtures set the number of votes that a poll needs to 5 (the default setting).
// Votes are best / recommended / not recommended.
//   900601 at 3: 3/2/0, exactly 5 votes       900606 at 4+: 10/0/0. at 5: 9 of 10 not recommended
//   900602 at 3: 3/1/0, only 4 votes          900607 at 4+: 6/2/0
//   900603 at 3: 3/3/0, best is a tie         900608 at 3+: 0/0/10. at 5+: 10/0/0
//   900604 at 3: 10/7/3, exactly 15% no       900609 no rows
//   900605 at 3: 10/8/3, just under 15% no    900610 at 2 only
const withPoll = (
  name: "recommendedPlayerCount" | "bestPlayerCount",
  players: number,
  insufficientData: "include" | "exclude",
  options: { not?: boolean; firstId?: number; lastId?: number } = {},
) =>
  organizer.matchingIds(
    filterOf(criterion({ criterion: name, players, insufficientData }, { not: options.not })),
    options.firstId ?? 900601,
    options.lastId ?? 900610,
  );

describe("recommended player count", () => {
  it("matches games where fewer than 15% of the votes are not recommended", async () => {
    // 900604 has exactly 15% not recommended. 900605 has just under.
    expect(await withPoll("recommendedPlayerCount", 3, "exclude")).toEqual([
      900601, 900603, 900605,
    ]);
  });

  it("leaves out games without enough votes or without a poll row when data is excluded", async () => {
    const matching = await withPoll("recommendedPlayerCount", 3, "exclude");
    expect(matching).not.toContain(900602);
    expect(matching).not.toContain(900609);
    expect(matching).not.toContain(900610);
  });

  it("matches games without enough data when data is included, but still applies the rule to the others", async () => {
    expect(await withPoll("recommendedPlayerCount", 3, "include")).toEqual([
      900601, 900602, 900603, 900605, 900606, 900607, 900608, 900609, 900610,
    ]);
  });

  it("excludes games without enough data when the field is left out", async () => {
    const matching = await organizer.matchingIds(
      filterOf({
        kind: "criterion",
        not: false,
        criterion: "recommendedPlayerCount",
        players: 3,
      } as never),
      900601,
      900610,
    );
    expect(matching).toEqual([900601, 900603, 900605]);
  });

  it("matches games without enough data when the criterion is negated", async () => {
    expect(await withPoll("recommendedPlayerCount", 3, "exclude", { not: true })).toEqual([
      900602, 900604, 900606, 900607, 900608, 900609, 900610,
    ]);
  });

  it("uses the plain row for a player count before an N+ row", async () => {
    // 900606 has a plain row at 5 with 90% not recommended, and a 4+ row that would pass.
    expect(
      await withPoll("recommendedPlayerCount", 5, "exclude", { firstId: 900606, lastId: 900608 }),
    ).toEqual([900607]);
  });

  it("uses an N+ row for the counts above N", async () => {
    expect(
      await withPoll("recommendedPlayerCount", 6, "exclude", { firstId: 900606, lastId: 900608 }),
    ).toEqual([900606, 900607, 900608]);
  });

  it("does not use an N+ row for N itself", async () => {
    // 900606 and 900607 only have a 4+ row, so they have no data at 4.
    expect(
      await withPoll("recommendedPlayerCount", 4, "include", { firstId: 900606, lastId: 900608 }),
    ).toEqual([900606, 900607]);
  });
});

describe("best player count", () => {
  it("matches games where best has more votes than recommended and not recommended", async () => {
    // 900603 is a tie between best and recommended, so it is not best.
    expect(await withPoll("bestPlayerCount", 3, "exclude")).toEqual([900601, 900604, 900605]);
  });

  it("matches games without enough data when data is included", async () => {
    expect(await withPoll("bestPlayerCount", 3, "include")).toEqual([
      900601, 900602, 900604, 900605, 900606, 900607, 900608, 900609, 900610,
    ]);
  });

  it("uses the N+ row with the largest N below the player count", async () => {
    // 900608 has 3+ (all not recommended) and 5+ (all best). At 7 the 5+ row counts.
    expect(
      await withPoll("bestPlayerCount", 7, "exclude", { firstId: 900608, lastId: 900608 }),
    ).toEqual([900608]);
    expect(
      await withPoll("bestPlayerCount", 4, "exclude", { firstId: 900608, lastId: 900608 }),
    ).toEqual([]);
  });

  it("uses a 4+ row for 5 players", async () => {
    expect(
      await withPoll("bestPlayerCount", 5, "exclude", { firstId: 900606, lastId: 900608 }),
    ).toEqual([900607]);
  });
});

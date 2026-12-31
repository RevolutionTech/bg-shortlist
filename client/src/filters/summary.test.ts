import type { CriterionNode, FilterNode, GroupNode } from "@bg-shortlist/server/filters/definition";
import { describe, expect, it } from "vitest";
import { buildChips } from "./chips";
import { describeCriterion, type NameLookup, summarizeFilter } from "./summary";

const names: NameLookup = {
  publishers: new Map([
    [20, "Z-Man Games"],
    [21, "KOSMOS"],
  ]),
  categories: new Map([
    [30, "Card Game"],
    [31, "Economic"],
  ]),
  mechanics: new Map([
    [1, "Dice Rolling"],
    [2, "Worker Placement"],
  ]),
  families: new Map([[10, "Series: Pandemic"]]),
  collections: new Map([[5, "Game Cafe"]]),
  savedFilters: new Map([["11111111-1111-4111-8111-111111111111", "Party games"]]),
};

const owned: CriterionNode = {
  kind: "criterion",
  not: false,
  criterion: "collectionStatus",
  match: { type: "isOneOf", values: ["own"] },
};
const bestAtFour: CriterionNode = {
  kind: "criterion",
  not: false,
  criterion: "bestPlayerCount",
  players: 4,
  insufficientData: "exclude",
};
const recommendedAtFour: CriterionNode = {
  kind: "criterion",
  not: false,
  criterion: "recommendedPlayerCount",
  players: 4,
  insufficientData: "exclude",
};
const partyGames: FilterNode = {
  kind: "savedFilter",
  filterId: "11111111-1111-4111-8111-111111111111",
  not: true,
};

const group = (operator: "and" | "or", children: FilterNode[], not = false): GroupNode => ({
  kind: "group",
  operator,
  not,
  children,
});

describe("summary of a filter", () => {
  it("writes nested groups, OR and NOT in one line", () => {
    const root = group("and", [owned, group("or", [bestAtFour, recommendedAtFour]), partyGames]);

    expect(summarizeFilter(root, names)).toBe(
      'Owned AND NOT "Party games" AND (Recommended at 4 OR Best at 4)',
    );
  });

  it("lists criteria in the order of the criteria list, then saved filters, then groups", () => {
    const root = group("and", [
      group("or", [bestAtFour, recommendedAtFour]),
      partyGames,
      bestAtFour,
      owned,
    ]);

    expect(summarizeFilter(root, names)).toBe(
      'Owned AND Best at 4 AND NOT "Party games" AND (Recommended at 4 OR Best at 4)',
    );
  });

  it("says that all games match when the filter is empty", () => {
    expect(summarizeFilter(group("and", []), names)).toBe("No filter. All games match.");
  });

  it("skips empty groups", () => {
    expect(summarizeFilter(group("and", [owned, group("or", [])]), names)).toBe("Owned");
  });

  it("puts NOT before a group in brackets", () => {
    const root = group("and", [group("or", [bestAtFour, recommendedAtFour], true)]);

    expect(summarizeFilter(root, names)).toBe("NOT (Recommended at 4 OR Best at 4)");
  });

  it("names a saved filter that is not known as unknown", () => {
    const root = group("and", [
      { ...partyGames, filterId: "22222222-2222-4222-8222-222222222222" },
    ]);

    expect(summarizeFilter(root, names)).toBe('NOT "Unknown filter"');
  });
});

describe("text of a criterion", () => {
  it("lists statuses with or / and", () => {
    expect(
      describeCriterion(
        { ...owned, match: { type: "isOneOf", values: ["own", "wishlist"] } },
        names,
      ),
    ).toBe("Owned or Wishlist");
    expect(
      describeCriterion(
        { ...owned, match: { type: "hasAllOf", values: ["own", "wishlist"] } },
        names,
      ),
    ).toBe("Owned and Wishlist");
  });

  it("uses the names of mechanics, and shortens a long list", () => {
    const mechanics: CriterionNode = {
      kind: "criterion",
      not: false,
      criterion: "mechanic",
      match: { type: "hasAnyOf", values: [1, 2, 3, 4, 5] },
    };

    expect(describeCriterion(mechanics, names)).toBe(
      "Mechanic: Dice Rolling, Worker Placement, #3 and 2 more",
    );
  });

  it("says any or all of the categories", () => {
    const categories: CriterionNode = {
      kind: "criterion",
      not: false,
      criterion: "category",
      match: { type: "hasAnyOf", values: [30, 31] },
    };

    expect(describeCriterion(categories, names)).toBe("Category: Card Game or Economic");
    expect(
      describeCriterion({ ...categories, match: { type: "hasAllOf", values: [30, 31] } }, names),
    ).toBe("Category: Card Game and Economic");
  });

  it("lists the primary publishers with or", () => {
    const publishers: CriterionNode = {
      kind: "criterion",
      not: false,
      criterion: "primaryPublisher",
      match: { type: "isOneOf", values: [20, 21] },
    };

    expect(describeCriterion(publishers, names)).toBe("Primary publisher: Z-Man Games or KOSMOS");
  });

  it("says where a play count applies", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCount",
          match: { type: "atLeast", count: 3 },
          location: { type: "isOneOf", values: ["Home", "Cafe"] },
        },
        names,
      ),
    ).toBe("Played 3+ times at Home or Cafe");
  });

  it("says with how many players a play count applies", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCount",
          match: { type: "atLeast", count: 2 },
          players: { type: "equals", players: 4 },
        },
        names,
      ),
    ).toBe("Played 2+ times, with 4 players");
  });

  it("says a range of players", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCount",
          match: { type: "played" },
          players: { type: "between", from: 3, to: 5 },
        },
        names,
      ),
    ).toBe("Played, with 3–5 players");
  });

  it("says the players with a minimum and a maximum", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCount",
          match: { type: "played" },
          players: { type: "atMost", players: 2 },
        },
        names,
      ),
    ).toBe("Played, with at most 2 players");
  });

  it("says the days that a play count applies from", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCount",
          match: { type: "notPlayed" },
          playedOn: { from: "2025-01-01" },
        },
        names,
      ),
    ).toBe("Never played, since 2025-01-01");
  });

  it("says the days that a play count applies until", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCount",
          match: { type: "played" },
          playedOn: { to: "2025-06-30" },
        },
        names,
      ),
    ).toBe("Played, until 2025-06-30");
  });

  it("says a range of days", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCount",
          match: { type: "played" },
          playedOn: { from: "2025-01-01", to: "2025-06-30" },
        },
        names,
      ),
    ).toBe("Played, from 2025-01-01 to 2025-06-30");
  });

  it("says the last days that a play count applies to", () => {
    const playedLast = (days: number) =>
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCount",
          match: { type: "played" },
          playedOn: { type: "last", days },
        },
        names,
      );

    expect(playedLast(30)).toBe("Played, in the last 30 days");
    expect(playedLast(1)).toBe("Played, in the last day");
  });

  it("says every subfilter of a play count in one text", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCount",
          match: { type: "atLeast", count: 2 },
          location: { type: "isOneOf", values: ["Home"] },
          players: { type: "equals", players: 4 },
          playedOn: { from: "2025-01-01" },
        },
        names,
      ),
    ).toBe("Played 2+ times at Home, with 4 players, since 2025-01-01");
  });

  it("writes a time that a game fits in", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playingTime",
          match: { type: "fitsWithin", minutes: 30 },
        },
        names,
      ),
    ).toBe("Fits in 30 min");
  });

  it("writes a time that a game takes at least", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playingTime",
          match: { type: "atLeast", minutes: 45 },
        },
        names,
      ),
    ).toBe("At least 45 min");
  });

  it("writes a time range", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playingTime",
          match: { type: "between", from: 30, to: 60 },
        },
        names,
      ),
    ).toBe("30–60 min");
  });

  it("says when games with few votes also match", () => {
    expect(describeCriterion({ ...bestAtFour, insufficientData: "include" }, names)).toBe(
      "Best at 4 (or few votes)",
    );
  });
});

describe("text of a tags criterion", () => {
  it("shows hyphens in tag names as spaces", () => {
    const tags: CriterionNode = {
      kind: "criterion",
      not: false,
      criterion: "tags",
      match: { type: "hasAnyOf", values: ["Two-Player", "Co-op"] },
    };
    expect(describeCriterion(tags, names)).toBe("Tag: Two Player or Co op");
    expect(
      describeCriterion({ ...tags, match: { type: "hasNone", values: ["Two-Player"] } }, names),
    ).toBe("No tag: Two Player");
  });
});

describe("chips", () => {
  it("shows an empty chip for each chosen criterion that the filter does not have", () => {
    const chips = buildChips(group("and", []), ["collectionStatus", "playingTime"]);

    expect(chips).toEqual([
      { kind: "empty", criterion: "collectionStatus" },
      { kind: "empty", criterion: "playingTime" },
    ]);
  });

  it("shows the active criterion on the chip of its kind", () => {
    const chips = buildChips(group("and", [owned]), ["collectionStatus", "playingTime"]);

    expect(chips[0]).toEqual({
      kind: "active",
      criterion: "collectionStatus",
      path: [0],
      node: owned,
    });
    expect(chips[1]).toEqual({ kind: "empty", criterion: "playingTime" });
  });

  it("adds a chip for each other criterion in the main group, but not for groups or references", () => {
    const root = group("and", [bestAtFour, group("or", [owned]), partyGames]);

    const chips = buildChips(root, ["collectionStatus"]);

    expect(chips.map((chip) => [chip.kind, chip.criterion])).toEqual([
      ["empty", "collectionStatus"],
      ["active", "bestPlayerCount"],
    ]);
  });

  it("gives a second criterion of the same kind its own chip", () => {
    const root = group("and", [owned, { ...owned, not: true }]);

    const chips = buildChips(root, ["collectionStatus"]);

    expect(chips.map((chip) => chip.kind === "active" && chip.path)).toEqual([[0], [1]]);
  });
});

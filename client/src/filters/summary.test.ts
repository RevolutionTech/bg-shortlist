import type { CriterionNode, FilterNode, GroupNode } from "@bg-shortlist/server/filters/definition";
import { describe, expect, it } from "vitest";
import { buildChips } from "./chips";
import { describeCriterion, type NameLookup, summarizeFilter } from "./summary";

const names: NameLookup = {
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
      'Owned AND (Best at 4 OR Recommended at 4) AND NOT "Party games"',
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

    expect(summarizeFilter(root, names)).toBe("NOT (Best at 4 OR Recommended at 4)");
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

  it("says where a play count applies", () => {
    expect(
      describeCriterion(
        {
          kind: "criterion",
          not: false,
          criterion: "playCountAtLocation",
          location: "Home",
          match: { type: "atLeast", count: 3 },
        },
        names,
      ),
    ).toBe("Played 3+ times at Home");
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

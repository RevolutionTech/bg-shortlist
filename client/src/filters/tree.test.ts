import type { FilterNode, GroupNode } from "@bg-shortlist/server/filters/definition";
import { describe, expect, it } from "vitest";
import {
  addChild,
  canAddGroup,
  countLeaves,
  emptyFilter,
  isSameFilter,
  listGroups,
  moveNode,
  newGroup,
  nodeAt,
  orderedChildren,
  removeNode,
  setOperator,
  toggleNot,
} from "./tree";

const owned: FilterNode = {
  kind: "criterion",
  not: false,
  criterion: "collectionStatus",
  match: { type: "isOneOf", values: ["own"] },
};
const bestAtFour: FilterNode = {
  kind: "criterion",
  not: false,
  criterion: "bestPlayerCount",
  players: 4,
  insufficientData: "exclude",
};
const baseGames: FilterNode = {
  kind: "criterion",
  not: false,
  criterion: "gameType",
  match: { type: "isOneOf", values: ["base_game"] },
};
const playedAtAll: FilterNode = {
  kind: "criterion",
  not: false,
  criterion: "playCount",
  match: { type: "played" },
};
const savedReference: FilterNode = {
  kind: "savedFilter",
  filterId: "6f1c2a3e-7b1d-4a52-9d57-1c0e0a1a2b3c",
  not: false,
};

function group(operator: "and" | "or", children: FilterNode[], not = false): GroupNode {
  return { kind: "group", operator, not, children };
}

function nested(depth: number): GroupNode {
  return depth === 1 ? group("and", []) : group("and", [nested(depth - 1)]);
}

describe("adding and removing nodes", () => {
  it("adds a node at the end of a group at any depth", () => {
    const root = group("and", [owned, group("or", [bestAtFour])]);

    const result = addChild(root, [1], savedReference);

    expect(nodeAt(result, [1, 1])).toEqual(savedReference);
    expect(nodeAt(result, [1, 0])).toEqual(bestAtFour);
  });

  it("does not change the tree that it was given", () => {
    const root = group("and", [owned]);

    addChild(root, [], bestAtFour);
    removeNode(root, [0]);

    expect(root.children).toEqual([owned]);
  });

  it("removes a node and keeps its siblings in order", () => {
    const root = group("and", [owned, bestAtFour, savedReference]);

    expect(removeNode(root, [1]).children).toEqual([owned, savedReference]);
  });

  it("removes a whole group with its children", () => {
    const root = group("and", [owned, group("or", [bestAtFour, savedReference])]);

    expect(removeNode(root, [1]).children).toEqual([owned]);
  });

  it("never removes the main group", () => {
    const root = group("and", [owned]);

    expect(removeNode(root, [])).toBe(root);
  });
});

describe("changing a node", () => {
  it("turns NOT on and off for a criterion", () => {
    const root = group("and", [owned]);

    const negated = toggleNot(root, [0]);

    expect(nodeAt(negated, [0])).toMatchObject({ not: true });
    expect(nodeAt(toggleNot(negated, [0]), [0])).toMatchObject({ not: false });
  });

  it("turns NOT on for a group", () => {
    const root = group("and", [group("or", [owned])]);

    expect(nodeAt(toggleNot(root, [0]), [0])).toMatchObject({ kind: "group", not: true });
  });

  it("changes the operator of a nested group only", () => {
    const root = group("and", [group("and", [owned]), group("and", [bestAtFour])]);

    const result = setOperator(root, [1], "or");

    expect(nodeAt(result, [1])).toMatchObject({ operator: "or" });
    expect(nodeAt(result, [0])).toMatchObject({ operator: "and" });
    expect(result.operator).toBe("and");
  });
});

describe("moving a node", () => {
  it("moves a criterion into another group", () => {
    const root = group("and", [owned, group("or", [bestAtFour])]);

    const result = moveNode(root, [0], [0 + 1]);

    expect(result?.children).toHaveLength(1);
    expect(nodeAt(result as GroupNode, [0, 1])).toEqual(owned);
  });

  it("moves a criterion out of a group into the main group", () => {
    const root = group("and", [group("or", [owned, bestAtFour])]);

    const result = moveNode(root, [0, 0], []);

    expect(result?.children).toEqual([group("or", [bestAtFour]), owned]);
  });

  it("moves a group with its children", () => {
    const root = group("and", [group("or", [owned]), group("or", [])]);

    const result = moveNode(root, [0], [1]);

    expect(result?.children).toEqual([group("or", [group("or", [owned])])]);
  });

  it("refuses to move a group into itself or into a group inside it", () => {
    const root = group("and", [group("or", [group("and", [])])]);

    expect(moveNode(root, [0], [0])).toBeNull();
    expect(moveNode(root, [0], [0, 0])).toBeNull();
  });

  it("refuses a move that makes the groups nest deeper than 8 levels", () => {
    const eightLevels = nested(7); // the main group and 6 more groups inside it
    const root = group("and", [eightLevels, group("and", [group("and", [])])]);
    // Moving the second group, which has 2 levels, into the deepest group makes 9 levels.
    const deepest = [0, 0, 0, 0, 0, 0];

    expect(moveNode(root, [1], deepest)).toBeNull();
  });

  it("refuses to move the main group", () => {
    expect(moveNode(group("and", [group("or", [])]), [], [0])).toBeNull();
  });
});

describe("groups", () => {
  it("lists every group with a label and its depth", () => {
    const root = group("and", [owned, group("or", [group("and", [])]), group("or", [])]);

    expect(listGroups(root).map(({ label, depth, path }) => ({ label, depth, path }))).toEqual([
      { label: "Main group", depth: 1, path: [] },
      { label: "Group 1", depth: 2, path: [1] },
      { label: "Group 1.1", depth: 3, path: [1, 0] },
      { label: "Group 2", depth: 2, path: [2] },
    ]);
  });

  it("allows a new group until the groups are 8 levels deep", () => {
    const sevenLevels = nested(7);
    const eightLevels = addChild(sevenLevels, [0, 0, 0, 0, 0, 0], newGroup());

    expect(canAddGroup(sevenLevels, [0, 0, 0, 0, 0, 0])).toBe(true);
    expect(canAddGroup(eightLevels, [0, 0, 0, 0, 0, 0, 0])).toBe(false);
  });
});

describe("the order of the children of a group", () => {
  it("puts criteria in the order of the criteria list", () => {
    const root = group("and", [playedAtAll, bestAtFour, baseGames, owned]);

    expect(
      orderedChildren(root).map(({ node }) => (node as { criterion: string }).criterion),
    ).toEqual(["gameType", "collectionStatus", "playCount", "bestPlayerCount"]);
  });

  it("keeps the stored order of criteria of the same kind", () => {
    const wishlisted: FilterNode = { ...owned, match: { type: "isOneOf", values: ["wishlist"] } };
    const root = group("and", [wishlisted, baseGames, owned]);

    expect(orderedChildren(root).map(({ index }) => index)).toEqual([1, 0, 2]);
  });

  it("puts saved filters after criteria and groups after saved filters", () => {
    const inner = group("or", []);
    const root = group("and", [inner, savedReference, playedAtAll, baseGames]);

    expect(orderedChildren(root).map(({ node }) => node)).toEqual([
      baseGames,
      playedAtAll,
      savedReference,
      inner,
    ]);
  });

  it("gives the stored index of each child", () => {
    const root = group("and", [playedAtAll, baseGames]);

    expect(orderedChildren(root)).toEqual([
      { node: baseGames, index: 1 },
      { node: playedAtAll, index: 0 },
    ]);
  });

  it("numbers groups in the order they are shown", () => {
    const first = group("and", [owned]);
    const second = group("or", [bestAtFour]);
    const root = group("and", [second, savedReference, first]);

    expect(listGroups(root).map(({ label, path }) => ({ label, path }))).toEqual([
      { label: "Main group", path: [] },
      { label: "Group 1", path: [0] },
      { label: "Group 2", path: [2] },
    ]);
  });
});

describe("counting", () => {
  it("counts criteria and saved filter references, not groups", () => {
    const root = group("and", [owned, group("or", [bestAtFour, group("and", [])]), savedReference]);

    expect(countLeaves(root)).toBe(3);
  });

  it("counts nothing for an empty filter", () => {
    expect(countLeaves(emptyFilter().root)).toBe(0);
  });
});

describe("comparing filters", () => {
  it("treats the same tree as the same, whatever the order of the keys", () => {
    const first = { version: 1 as const, root: group("and", [owned]) };
    const reordered = JSON.parse(
      JSON.stringify({
        root: { children: [owned], not: false, operator: "and", kind: "group" },
        version: 1,
      }),
    );

    expect(isSameFilter(first, reordered)).toBe(true);
  });

  it("sees a different value as a change", () => {
    const first = { version: 1 as const, root: group("and", [owned]) };
    const second = {
      version: 1 as const,
      root: group("and", [toggleNot(group("and", [owned]), [0]).children[0] as FilterNode]),
    };

    expect(isSameFilter(first, second)).toBe(false);
  });
});

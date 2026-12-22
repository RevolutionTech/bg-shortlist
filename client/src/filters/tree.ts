import {
  CRITERION_NAMES,
  type FilterDefinition,
  type FilterNode,
  type GroupNode,
  groupDepthOf,
  MAX_GROUP_DEPTH,
  MAX_NODES,
} from "@bg-shortlist/server/filters/definition";

/** The position of a node: the child index at each level, starting at the root group. */
export type NodePath = readonly number[];

export const ROOT_PATH: NodePath = [];

export function emptyFilter(): FilterDefinition {
  return { version: 1, root: { kind: "group", operator: "and", not: false, children: [] } };
}

export function newGroup(operator: "and" | "or" = "and"): GroupNode {
  return { kind: "group", operator, not: false, children: [] };
}

export function nodeAt(root: GroupNode, path: NodePath): FilterNode | undefined {
  let node: FilterNode | undefined = root;
  for (const index of path) {
    if (node?.kind !== "group") return undefined;
    node = node.children[index];
  }
  return node;
}

export function groupAt(root: GroupNode, path: NodePath): GroupNode | undefined {
  const node = nodeAt(root, path);
  return node?.kind === "group" ? node : undefined;
}

function replaceAt(root: GroupNode, path: NodePath, change: (node: FilterNode) => FilterNode) {
  const walk = (node: FilterNode, remaining: NodePath): FilterNode => {
    const [index, ...rest] = remaining;
    if (index === undefined) return change(node);
    if (node.kind !== "group" || node.children[index] === undefined) return node;
    const children = node.children.map((child, position) =>
      position === index ? walk(child, rest) : child,
    );
    return { ...node, children };
  };
  return walk(root, path) as GroupNode;
}

export function updateNode(root: GroupNode, path: NodePath, node: FilterNode): GroupNode {
  return replaceAt(root, path, () => node);
}

export function toggleNot(root: GroupNode, path: NodePath): GroupNode {
  return replaceAt(root, path, (node) => ({ ...node, not: !node.not }));
}

export function setOperator(root: GroupNode, path: NodePath, operator: "and" | "or"): GroupNode {
  return replaceAt(root, path, (node) => (node.kind === "group" ? { ...node, operator } : node));
}

/** Adds a node at the end of a group. */
export function addChild(root: GroupNode, groupPath: NodePath, child: FilterNode): GroupNode {
  return replaceAt(root, groupPath, (node) =>
    node.kind === "group" ? { ...node, children: [...node.children, child] } : node,
  );
}

/** Removes a node. The root group cannot be removed. */
export function removeNode(root: GroupNode, path: NodePath): GroupNode {
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1];
  if (index === undefined) return root;
  return replaceAt(root, parentPath, (node) =>
    node.kind === "group"
      ? { ...node, children: node.children.filter((_, position) => position !== index) }
      : node,
  );
}

export function isSamePath(first: NodePath, second: NodePath) {
  return (
    first.length === second.length && first.every((index, position) => index === second[position])
  );
}

/** True when `path` is `ancestor` or is inside it. */
export function isInside(path: NodePath, ancestor: NodePath) {
  return (
    path.length >= ancestor.length && ancestor.every((index, position) => index === path[position])
  );
}

/**
 * Moves a node to the end of another group. Returns null when the move is not allowed: the root
 * cannot move, a group cannot go into itself or its descendants, and the result must stay within
 * the depth limit.
 */
export function moveNode(root: GroupNode, from: NodePath, toGroup: NodePath): GroupNode | null {
  const node = nodeAt(root, from);
  const target = groupAt(root, toGroup);
  if (!node || !target || from.length === 0) return null;
  if (isInside(toGroup, from)) return null;

  const parentLength = from.length - 1;
  const removedIndex = from[parentLength] as number;
  const isInSameParent = isInside(toGroup, from.slice(0, parentLength));
  const adjustedTarget =
    isInSameParent &&
    toGroup.length > parentLength &&
    (toGroup[parentLength] as number) > removedIndex
      ? toGroup.map((index, position) => (position === parentLength ? index - 1 : index))
      : toGroup;

  const moved = addChild(removeNode(root, from), adjustedTarget, node);
  return groupDepthOf(moved) > MAX_GROUP_DEPTH ? null : moved;
}

/**
 * The children of a group in the order they are shown: criteria in the order of the criteria
 * list, then saved filters, then groups. Nodes of the same kind keep their stored order. Each
 * entry has the stored index, which is the one that paths use.
 */
export function orderedChildren(group: GroupNode): { node: FilterNode; index: number }[] {
  const rank = (node: FilterNode) => {
    if (node.kind === "criterion") return CRITERION_NAMES.indexOf(node.criterion);
    return node.kind === "savedFilter" ? CRITERION_NAMES.length : CRITERION_NAMES.length + 1;
  };
  return group.children
    .map((node, index) => ({ node, index }))
    .sort((first, second) => rank(first.node) - rank(second.node) || first.index - second.index);
}

export type GroupEntry = { path: NodePath; group: GroupNode; depth: number; label: string };

/** Every group, in reading order. The root group has depth 1 and the label "Main group". */
export function listGroups(root: GroupNode): GroupEntry[] {
  const entries: GroupEntry[] = [];
  const walk = (group: GroupNode, path: NodePath, label: string) => {
    entries.push({ path, group, depth: path.length + 1, label });
    let groupNumber = 0;
    orderedChildren(group).forEach(({ node: child, index }) => {
      if (child.kind !== "group") return;
      groupNumber += 1;
      walk(
        child,
        [...path, index],
        label === "Main group" ? `Group ${groupNumber}` : `${label}.${groupNumber}`,
      );
    });
  };
  walk(root, ROOT_PATH, "Main group");
  return entries;
}

/** Counts the criteria and saved filter references. Groups do not count. */
export function countLeaves(node: FilterNode): number {
  if (node.kind === "group")
    return node.children.reduce((total, child) => total + countLeaves(child), 0);
  return 1;
}

export function countAllNodes(node: FilterNode): number {
  if (node.kind !== "group") return 1;
  return 1 + node.children.reduce((total, child) => total + countAllNodes(child), 0);
}

export function canAddGroup(root: GroupNode, parentPath: NodePath) {
  const parent = groupAt(root, parentPath);
  if (!parent) return false;
  const addedDepth = parentPath.length + 2;
  return addedDepth <= MAX_GROUP_DEPTH && countAllNodes(root) < MAX_NODES;
}

export function canAddNode(root: GroupNode) {
  return countAllNodes(root) < MAX_NODES;
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([first], [second]) => first.localeCompare(second))
        .map(([key, entry]) => [key, canonical(entry)]),
    );
  }
  return value;
}

/** True when two filters have the same tree. Key order does not matter. */
export function isSameFilter(first: FilterDefinition, second: FilterDefinition) {
  return JSON.stringify(canonical(first)) === JSON.stringify(canonical(second));
}

import type {
  CriterionName,
  CriterionNode,
  GroupNode,
} from "@bg-shortlist/server/filters/definition";
import type { NodePath } from "./tree";

export type Chip =
  | { kind: "empty"; criterion: CriterionName }
  | { kind: "active"; criterion: CriterionName; path: NodePath; node: CriterionNode };

/**
 * The chips of the row: one for each chosen criterion, then one for each other criterion that is
 * a direct child of the main group. A chosen criterion that the main group already has shows
 * that criterion. A second criterion of the same kind gets its own chip at the end.
 */
export function buildChips(root: GroupNode, chosen: readonly CriterionName[]): Chip[] {
  const active = root.children.flatMap((child, index) =>
    child.kind === "criterion" ? [{ node: child, path: [index] as NodePath }] : [],
  );
  const used = new Set<number>();
  const chips: Chip[] = chosen.map((criterion) => {
    const found = active.find(
      (entry) => entry.node.criterion === criterion && !used.has(entry.path[0] as number),
    );
    if (!found) return { kind: "empty", criterion };
    used.add(found.path[0] as number);
    return { kind: "active", criterion, path: found.path, node: found.node };
  });
  for (const entry of active) {
    if (used.has(entry.path[0] as number)) continue;
    chips.push({
      kind: "active",
      criterion: entry.node.criterion,
      path: entry.path,
      node: entry.node,
    });
  }
  return chips;
}

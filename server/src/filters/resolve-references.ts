import { inArray } from "drizzle-orm";
import type { Transaction } from "../db/roles";
import { savedFilters } from "../db/schema";
import {
  type FilterDefinition,
  type FilterNode,
  filterDefinitionSchema,
  type GroupNode,
  type ResolvedGroup,
  type ResolvedNode,
} from "./definition";
import { filterTooLarge, referenceCycle, unknownFilter } from "./errors";

// Two references to the same filter can double the size of the expanded tree at each level.
const MAX_EXPANDED_NODES = 5_000;

/** The ids of the saved filters that a definition references directly. */
export function collectReferencedFilterIds(definition: FilterDefinition): string[] {
  const ids = new Set<string>();
  const visit = (node: FilterNode) => {
    if (node.kind === "savedFilter") ids.add(node.filterId);
    else if (node.kind === "group") node.children.forEach(visit);
  };
  visit(definition.root);
  return [...ids];
}

/**
 * Replaces every saved filter reference by the current root of the referenced filter, at any
 * depth. A reference becomes a group, so NOT on a reference keeps working.
 *
 * Throws a `FilterRefusal` when a reference points to a missing filter (400) or the references
 * form a cycle (409). The save checks cycles too. This is the second guard.
 */
export async function expandSavedFilters(
  transaction: Transaction,
  definition: FilterDefinition,
): Promise<ResolvedGroup> {
  const loaded = new Map<string, GroupNode>();
  let pending = collectReferencedFilterIds(definition);

  while (pending.length > 0) {
    const rows = await transaction
      .select({ id: savedFilters.id, definition: savedFilters.definition })
      .from(savedFilters)
      .where(inArray(savedFilters.id, pending));
    const missing = pending.filter((id) => !rows.some((row) => row.id === id));
    if (missing.length > 0) throw unknownFilter(missing);

    const discovered = new Set<string>();
    for (const row of rows) {
      const stored = filterDefinitionSchema.parse(row.definition);
      loaded.set(row.id, stored.root);
      for (const id of collectReferencedFilterIds(stored as FilterDefinition)) {
        if (!loaded.has(id)) discovered.add(id);
      }
    }
    pending = [...discovered];
  }

  let expandedNodeCount = 0;
  const expand = (node: FilterNode, path: string[]): ResolvedNode => {
    expandedNodeCount += 1;
    if (expandedNodeCount > MAX_EXPANDED_NODES) throw filterTooLarge();
    if (node.kind === "criterion") return node;
    if (node.kind === "group") {
      return { ...node, children: node.children.map((child) => expand(child, path)) };
    }
    if (path.includes(node.filterId)) throw referenceCycle([...path, node.filterId]);
    const referencedRoot = loaded.get(node.filterId);
    if (!referencedRoot) throw unknownFilter([node.filterId]);
    const expandedRoot = expand(referencedRoot, [...path, node.filterId]);
    return { kind: "group", operator: "and", not: node.not, children: [expandedRoot] };
  };

  return expand(definition.root, []) as ResolvedGroup;
}

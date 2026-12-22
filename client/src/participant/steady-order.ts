import { useState } from "react";

/**
 * Keeps the held order of the games. A game that is gone is dropped.
 * A game that is new goes at the end, in the order of the current sort.
 */
export function keepOrder(heldIds: readonly number[], sortedIds: readonly number[]): number[] {
  const present = new Set(sortedIds);
  const held = new Set(heldIds);
  return [...heldIds.filter((id) => present.has(id)), ...sortedIds.filter((id) => !held.has(id))];
}

const isSameOrder = (first: readonly number[], second: readonly number[]) =>
  first.length === second.length && first.every((id, index) => id === second[index]);

/**
 * The order of the game IDs stays the same while the person is on the page, so a card does not
 * move under a finger when a vote changes the sort. The order is made again only when `sortKey`
 * changes (the sort or the direction).
 */
export function useSteadyOrder(sortedIds: readonly number[], sortKey: string): number[] {
  const [held, setHeld] = useState({ sortKey, ids: [...sortedIds] });
  const ids = held.sortKey === sortKey ? keepOrder(held.ids, sortedIds) : [...sortedIds];
  if (held.sortKey !== sortKey || !isSameOrder(held.ids, ids)) {
    setHeld({ sortKey, ids });
  }
  return ids;
}

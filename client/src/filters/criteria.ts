import type { CollectionStatus, CriterionName } from "@bg-shortlist/server/filters/definition";

export type CriterionInfo = {
  name: CriterionName;
  /** The name in menus and on chips that have no value yet. */
  label: string;
};

// The order of the criteria table.
export const CRITERIA: CriterionInfo[] = [
  { name: "gameType", label: "Game type" },
  { name: "collectionStatus", label: "Collection status" },
  { name: "yearPublished", label: "Year published" },
  { name: "primaryPublisher", label: "Primary publisher" },
  { name: "category", label: "Categories" },
  { name: "mechanic", label: "Mechanics" },
  { name: "family", label: "Families" },
  { name: "playingTime", label: "Playing time" },
  { name: "inventoryLocation", label: "Inventory location" },
  { name: "playCount", label: "Play count" },
  { name: "officialPlayerCount", label: "Official player count" },
  { name: "recommendedPlayerCount", label: "Recommended player count" },
  { name: "bestPlayerCount", label: "Best player count" },
  { name: "tags", label: "Tags" },
  { name: "collection", label: "Where to play collections" },
];

export function criterionLabel(name: CriterionName) {
  return CRITERIA.find((criterion) => criterion.name === name)?.label ?? name;
}

export const STATUS_LABELS: Record<CollectionStatus, string> = {
  own: "Owned",
  prev_owned: "Previously owned",
  for_trade: "For trade",
  want: "Want",
  want_to_play: "Want to play",
  want_to_buy: "Want to buy",
  wishlist: "Wishlist",
  preordered: "Preordered",
};

export const GAME_TYPE_LABELS = { base_game: "Base game", expansion: "Expansion" } as const;

import type {
  CollectionStatus,
  CriterionNode,
  FilterNode,
  GroupNode,
} from "@bg-shortlist/server/filters/definition";
import { GAME_TYPE_LABELS, STATUS_LABELS } from "./criteria";
import { tagLabel } from "./tags";
import { orderedChildren } from "./tree";

/** The names of the things that criteria point to by id. */
export type NameLookup = {
  publishers: ReadonlyMap<number, string>;
  categories: ReadonlyMap<number, string>;
  mechanics: ReadonlyMap<number, string>;
  families: ReadonlyMap<number, string>;
  collections: ReadonlyMap<number, string>;
  savedFilters: ReadonlyMap<string, string>;
};

export const EMPTY_NAMES: NameLookup = {
  publishers: new Map(),
  categories: new Map(),
  mechanics: new Map(),
  families: new Map(),
  collections: new Map(),
  savedFilters: new Map(),
};

const MAX_LISTED_VALUES = 3;

function joinList(names: string[], connector: "or" | "and") {
  if (names.length <= MAX_LISTED_VALUES) return names.join(` ${connector} `);
  const shown = names.slice(0, MAX_LISTED_VALUES).join(", ");
  return `${shown} and ${names.length - MAX_LISTED_VALUES} more`;
}

const range = (from: number, to: number) => (from === to ? String(from) : `${from}–${to}`);

function playCountText(node: Extract<CriterionNode, { criterion: "playCount" }>) {
  const times = (count: number) => (count === 1 ? "1 time" : `${count} times`);
  const { match } = node;
  const place = node.location ? ` at ${joinList(node.location.values, "or")}` : "";
  let text: string;
  switch (match.type) {
    case "equals":
      text = `Played ${times(match.count)}${place}`;
      break;
    case "atLeast":
      text = `Played ${match.count}+ times${place}`;
      break;
    case "atMost":
      text = `Played at most ${times(match.count)}${place}`;
      break;
    case "between":
      text = `Played ${range(match.from, match.to)} times${place}`;
      break;
    case "played":
      text = `Played${place}`;
      break;
    case "notPlayed":
      text = `Never played${place}`;
      break;
  }
  return [text, playersText(node.players), playedOnText(node.playedOn)]
    .filter((part) => part !== null)
    .join(", ");
}

function playersText(players: Extract<CriterionNode, { criterion: "playCount" }>["players"]) {
  if (!players) return null;
  switch (players.type) {
    case "equals":
      return `with ${players.players} ${players.players === 1 ? "player" : "players"}`;
    case "atLeast":
      return `with ${players.players}+ players`;
    case "atMost":
      return `with at most ${players.players} ${players.players === 1 ? "player" : "players"}`;
    case "between":
      return `with ${range(players.from, players.to)} players`;
  }
}

function playedOnText(range: Extract<CriterionNode, { criterion: "playCount" }>["playedOn"]) {
  if (!range) return null;
  if ("type" in range)
    return range.days === 1 ? "in the last day" : `in the last ${range.days} days`;
  if (range.from !== undefined && range.to !== undefined)
    return `from ${range.from} to ${range.to}`;
  return range.from !== undefined ? `since ${range.from}` : `until ${range.to}`;
}

/** A short plain-language text for a criterion. It has no NOT, because the node adds that. */
export function describeCriterion(node: CriterionNode, names: NameLookup = EMPTY_NAMES): string {
  const lookup = <Key>(map: ReadonlyMap<Key, string>, key: Key) => map.get(key) ?? `#${key}`;
  switch (node.criterion) {
    case "gameType":
      return node.match.values.map((value) => GAME_TYPE_LABELS[value]).join(" or ");
    case "collectionStatus": {
      const labels = node.match.values.map((status: CollectionStatus) => STATUS_LABELS[status]);
      return joinList(labels, node.match.type === "isOneOf" ? "or" : "and");
    }
    case "primaryPublisher":
      return `Primary publisher: ${joinList(
        node.match.values.map((id) => lookup(names.publishers, id)),
        "or",
      )}`;
    case "category":
      return `Category: ${joinList(
        node.match.values.map((id) => lookup(names.categories, id)),
        node.match.type === "hasAnyOf" ? "or" : "and",
      )}`;
    case "mechanic":
      return `Mechanic: ${joinList(
        node.match.values.map((id) => lookup(names.mechanics, id)),
        node.match.type === "hasAnyOf" ? "or" : "and",
      )}`;
    case "family":
      return `Family: ${joinList(
        node.match.values.map((id) => lookup(names.families, id)),
        node.match.type === "hasAnyOf" ? "or" : "and",
      )}`;
    case "yearPublished": {
      const match = node.match;
      if (match.type === "equals") return `Year ${match.year}`;
      if (match.type === "before") return `Before ${match.year}`;
      if (match.type === "after") return `After ${match.year}`;
      return `Year ${range(match.from, match.to)}`;
    }
    case "playingTime": {
      const match = node.match;
      if (match.type === "fitsWithin") return `Fits in ${match.minutes} min`;
      if (match.type === "atLeast") return `At least ${match.minutes} min`;
      return `${range(match.from, match.to)} min`;
    }
    case "inventoryLocation":
      return node.match.type === "hasNone"
        ? "No inventory location"
        : `Location: ${joinList(node.match.values, "or")}`;
    case "playCount":
      return playCountText(node);
    case "officialPlayerCount": {
      const match = node.match;
      if (match.type === "supports") return `Supports ${match.players} players`;
      if (match.type === "supportsAllOf") return `Supports ${range(match.from, match.to)} players`;
      return `Exactly ${range(match.from, match.to)} players`;
    }
    case "recommendedPlayerCount":
      return `Recommended at ${node.players}${node.insufficientData === "include" ? " (or few votes)" : ""}`;
    case "bestPlayerCount":
      return `Best at ${node.players}${node.insufficientData === "include" ? " (or few votes)" : ""}`;
    case "tags": {
      const tags = node.match.values.map(tagLabel);
      if (node.match.type === "hasNone") return `No tag: ${joinList(tags, "or")}`;
      return `Tag: ${joinList(tags, node.match.type === "hasAnyOf" ? "or" : "and")}`;
    }
    case "collection":
      return `In collection: ${joinList(
        node.match.values.map((id) => lookup(names.collections, id)),
        node.match.type === "isInAnyOf" ? "or" : "and",
      )}`;
  }
}

/** The text for one criterion or saved filter reference, with NOT. */
export function describeLeaf(node: CriterionNode | FilterNode, names: NameLookup = EMPTY_NAMES) {
  if (node.kind === "group") return describeGroup(node, names);
  const text =
    node.kind === "criterion"
      ? describeCriterion(node, names)
      : `"${names.savedFilters.get(node.filterId) ?? "Unknown filter"}"`;
  return node.not ? `NOT ${text}` : text;
}

function describeGroup(group: GroupNode, names: NameLookup, isRoot = false): string {
  const parts = orderedChildren(group)
    .map(({ node }) => describeLeaf(node, names))
    .filter((part) => part !== "");
  if (parts.length === 0) return "";
  const joined = parts.join(group.operator === "and" ? " AND " : " OR ");
  if (group.not) return `NOT (${joined})`;
  return isRoot || parts.length === 1 ? joined : `(${joined})`;
}

/** One line for the whole filter. */
export function summarizeFilter(root: GroupNode, names: NameLookup = EMPTY_NAMES) {
  return describeGroup(root, names, true) || "No filter. All games match.";
}

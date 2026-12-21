import {
  type FilterDefinition,
  filterDefinitionSchema,
} from "@bg-shortlist/server/filters/definition";
import { SORTS, type Sort } from "@bg-shortlist/server/games/sorts";
import { z } from "zod";

export type SortDirection = "asc" | "desc";

/** What the address of the games page keeps, so reload, back and bookmarks keep the state. */
export type GamesSearchParams = {
  /** The search text. */
  q?: string;
  sort?: Sort;
  dir?: SortDirection;
  filter?: FilterDefinition;
  /** The saved filter that `filter` was loaded from. */
  saved?: string;
};

export const DEFAULT_SORT: Sort = "name";
export const DEFAULT_DIRECTION: SortDirection = "asc";

/**
 * Reads the address. A part that is not valid is dropped, so a bad link shows the games page
 * with no filter and does not fail.
 *
 * Every key is in the result, also when it is undefined. The router adds the result to the raw
 * params, so a missing key would leave the raw value in place.
 */
export function validateGamesSearch(raw: Record<string, unknown>): GamesSearchParams {
  const sort = SORTS.find((name) => name === raw.sort);
  const filter = filterDefinitionSchema.safeParse(raw.filter);
  const saved = z.uuid().safeParse(raw.saved);
  const text = typeof raw.q === "number" ? String(raw.q) : raw.q;
  return {
    q: typeof text === "string" && text.trim() !== "" ? text : undefined,
    sort: sort && sort !== DEFAULT_SORT ? sort : undefined,
    dir: raw.dir === "desc" ? "desc" : undefined,
    filter: filter.success ? (filter.data as FilterDefinition) : undefined,
    saved: saved.success ? saved.data : undefined,
  };
}

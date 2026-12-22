import { SORTS, type Sort } from "@bg-shortlist/server/games/sorts";

export type ShareSort = "votes" | Sort;
export type ShareDirection = "asc" | "desc";

export const SHARE_SORTS: readonly ShareSort[] = ["votes", ...SORTS];

/** What the address of the share page keeps. A missing key means the default. */
export type ShareSearchParams = { sort?: ShareSort; dir?: ShareDirection };

export const defaultDirectionOf = (sort: ShareSort): ShareDirection =>
  sort === "votes" ? "desc" : "asc";

/**
 * Reads the address. A part that is not valid is dropped. Every key is in the result, also when
 * it is undefined, because the router adds the result to the raw params.
 */
export function validateShareSearch(raw: Record<string, unknown>): ShareSearchParams {
  const sort = SHARE_SORTS.find((name) => name === raw.sort);
  const effectiveSort = sort ?? "votes";
  const dir = raw.dir === "asc" || raw.dir === "desc" ? raw.dir : undefined;
  return {
    sort: sort && sort !== "votes" ? sort : undefined,
    dir: dir && dir !== defaultDirectionOf(effectiveSort) ? dir : undefined,
  };
}

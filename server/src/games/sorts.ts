// This file must not use Node-only APIs, so the client can import it.

export const SORTS = [
  "name",
  "year",
  "bggRank",
  "bggRating",
  "myRating",
  "weight",
  "playingTime",
  "playCount",
  "lastPlay",
  "acquisitionDate",
] as const;
export type Sort = (typeof SORTS)[number];
export type Direction = "asc" | "desc";

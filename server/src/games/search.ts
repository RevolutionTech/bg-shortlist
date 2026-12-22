import { type SQL, sql } from "drizzle-orm";
import type { Transaction } from "../db/roles";
import { compileFilter } from "../filters/compile";
import type { FilterDefinition } from "../filters/definition";
import { expandSavedFilters } from "../filters/resolve-references";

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

export type GameSummary = {
  bggId: number;
  name: string;
  type: "base_game" | "expansion" | null;
  yearPublished: number | null;
  imageUrl: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytimeMinutes: number | null;
  maxPlaytimeMinutes: number | null;
  bggRating: number | null;
  bggRank: number | null;
  weight: number | null;
  myRating: number | null;
  playCount: number;
  lastPlayedOn: string | null;
  acquisitionDate: string | null;
};

const SORT_EXPRESSIONS: Record<Sort, SQL> = {
  name: sql.raw("g.name"),
  year: sql.raw("g.year_published"),
  bggRank: sql.raw("g.bgg_rank"),
  bggRating: sql.raw("g.bgg_rating"),
  myRating: sql.raw("mine.my_rating"),
  weight: sql.raw("g.weight"),
  playingTime: sql.raw("coalesce(g.max_playtime_minutes, g.min_playtime_minutes)"),
  playCount: sql.raw("played.play_count"),
  lastPlay: sql.raw("played.last_played_on"),
  acquisitionDate: sql.raw("mine.acquisition_date"),
};

async function readContext(transaction: Transaction) {
  const [settings] = await transaction.execute<{
    bgg_username: string;
    sufficient_votes: number;
  }>(sql`select bgg_username, sufficient_votes from bg_shortlist.settings`);
  if (!settings) throw new Error("The settings row is missing.");
  return { bggUsername: settings.bgg_username, sufficientVotes: settings.sufficient_votes };
}

/** Reads the settings, expands saved filters and compiles the filter for the games query. */
export async function compileWhereFor(
  transaction: Transaction,
  filter: FilterDefinition | undefined,
) {
  const context = await readContext(transaction);
  const expandedRoot = filter ? await expandSavedFilters(transaction, filter) : undefined;
  return { context, where: compileFilter(expandedRoot, context) };
}

export async function countGames(transaction: Transaction, filter: FilterDefinition | undefined) {
  const { where } = await compileWhereFor(transaction, filter);
  const [row] = await transaction.execute<{ total: number }>(countQuery(where));
  return row?.total ?? 0;
}

export function pageQuery(
  where: SQL,
  context: { bggUsername: string },
  options: Pick<SearchOptions, "sort" | "direction" | "limit" | "offset">,
) {
  const direction = sql.raw(options.direction === "asc" ? "asc" : "desc");
  return sql`
    select g.bgg_id, g.name, g.type, g.year_published, g.image_url, g.min_players, g.max_players,
      g.min_playtime_minutes, g.max_playtime_minutes, g.bgg_rating, g.bgg_rank, g.weight,
      mine.my_rating, played.play_count, played.last_played_on, mine.acquisition_date
    from bgg.games g
    left join lateral (
      select max(ci.user_rating) as my_rating, max(ci.acquisition_date)::text as acquisition_date
      from bgg.collection_items ci
      where ci.bgg_id = g.bgg_id and ci.username = ${context.bggUsername}
    ) mine on true
    left join lateral (
      select coalesce(sum(p.quantity), 0)::integer as play_count, max(p.played_on)::text as last_played_on
      from bgg.plays p
      where p.bgg_id = g.bgg_id and p.username = ${context.bggUsername}
    ) played on true
    where ${where}
    order by ${SORT_EXPRESSIONS[options.sort]} ${direction} nulls last, g.name asc, g.bgg_id asc
    limit ${options.limit}::integer offset ${options.offset}::integer
  `;
}

export function countQuery(where: SQL) {
  return sql`select count(*)::integer as total from bgg.games g where ${where}`;
}

export type SearchOptions = {
  filter?: FilterDefinition | undefined;
  sort: Sort;
  direction: Direction;
  limit: number;
  offset: number;
};

export async function searchGames(transaction: Transaction, options: SearchOptions) {
  const { context, where } = await compileWhereFor(transaction, options.filter);
  const [totalRow] = await transaction.execute<{ total: number }>(countQuery(where));

  const rows = await transaction.execute<{
    bgg_id: number;
    name: string;
    type: GameSummary["type"];
    year_published: number | null;
    image_url: string | null;
    min_players: number | null;
    max_players: number | null;
    min_playtime_minutes: number | null;
    max_playtime_minutes: number | null;
    bgg_rating: number | null;
    bgg_rank: number | null;
    weight: number | null;
    my_rating: number | null;
    play_count: number;
    last_played_on: string | null;
    acquisition_date: string | null;
  }>(pageQuery(where, context, options));

  const games: GameSummary[] = rows.map((row) => ({
    bggId: row.bgg_id,
    name: row.name,
    type: row.type,
    yearPublished: row.year_published,
    imageUrl: row.image_url,
    minPlayers: row.min_players,
    maxPlayers: row.max_players,
    minPlaytimeMinutes: row.min_playtime_minutes,
    maxPlaytimeMinutes: row.max_playtime_minutes,
    bggRating: row.bgg_rating,
    bggRank: row.bgg_rank,
    weight: row.weight,
    myRating: row.my_rating,
    playCount: row.play_count,
    lastPlayedOn: row.last_played_on,
    acquisitionDate: row.acquisition_date,
  }));
  return { total: totalRow?.total ?? 0, games };
}

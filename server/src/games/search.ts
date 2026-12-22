import { type SQL, sql } from "drizzle-orm";
import type { Transaction } from "../db/roles";
import { compileFilter } from "../filters/compile";
import type { FilterDefinition } from "../filters/definition";
import { expandSavedFilters } from "../filters/resolve-references";
import type { Direction, Sort } from "./sorts";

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

export const SORT_EXPRESSIONS: Record<Sort, SQL> = {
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

export async function readContext(transaction: Transaction) {
  const [settings] = await transaction.execute<{
    bgg_username: string;
    sufficient_votes: number;
    time_zone: string;
  }>(sql`select bgg_username, sufficient_votes, time_zone from bg_shortlist.settings`);
  if (!settings) throw new Error("The settings row is missing.");
  return {
    bggUsername: settings.bgg_username,
    sufficientVotes: settings.sufficient_votes,
    timeZone: settings.time_zone,
  };
}

/**
 * The search text goes through the same normalization as the generated column
 * `bgg.game_names.name_normalized`, in SQL, so the two always agree. Normalization turns every
 * character that is not a letter or digit into a space, so the text has no LIKE wildcard left.
 * The escape is kept in case the normalization changes.
 */
function matchesSearchText(search: string): SQL {
  const normalized = sql`btrim(regexp_replace(regexp_replace(lower(${search}::text), '[''‘’]', '', 'g'), '[^[:alnum:]]+', ' ', 'g'))`;
  const pattern = sql`'%' || replace(replace(replace(${normalized}, '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%'`;
  return sql`(${normalized} = '' or exists (
    select 1 from bgg.game_names gn
    where gn.bgg_id = g.bgg_id and gn.name_normalized like ${pattern}
  ))`;
}

/**
 * Reads the settings, expands saved filters and compiles the filter and the search text for the
 * games query. A game matches the search when any of its names contains the text.
 */
export async function compileWhereFor(
  transaction: Transaction,
  filter: FilterDefinition | undefined,
  search?: string,
) {
  const context = await readContext(transaction);
  const expandedRoot = filter ? await expandSavedFilters(transaction, filter) : undefined;
  const filterWhere = compileFilter(expandedRoot, context);
  const where =
    search === undefined ? filterWhere : sql`(${filterWhere}) and ${matchesSearchText(search)}`;
  return { context, where };
}

export async function countGames(
  transaction: Transaction,
  filter: FilterDefinition | undefined,
  search?: string,
) {
  const { where } = await compileWhereFor(transaction, filter, search);
  const [row] = await transaction.execute<{ total: number }>(countQuery(where));
  return row?.total ?? 0;
}

/** The columns of `GameSummary`, over `bgg.games g` and the joins of `gameSummaryJoins`. */
export const GAME_SUMMARY_COLUMNS =
  sql.raw(`g.bgg_id, g.name, g.type, g.year_published, g.image_url,
  g.min_players, g.max_players, g.min_playtime_minutes, g.max_playtime_minutes, g.bgg_rating,
  g.bgg_rank, g.weight, mine.my_rating, played.play_count, played.last_played_on,
  mine.acquisition_date`);

export function gameSummaryJoins(context: { bggUsername: string }) {
  return sql`
    left join lateral (
      select max(ci.user_rating) as my_rating, max(ci.acquisition_date)::text as acquisition_date
      from bgg.collection_items ci
      where ci.bgg_id = g.bgg_id and ci.username = ${context.bggUsername}
    ) mine on true
    left join lateral (
      select coalesce(sum(p.quantity), 0)::integer as play_count, max(p.played_on)::text as last_played_on
      from bgg.plays p
      where p.bgg_id = g.bgg_id and p.username = ${context.bggUsername}
    ) played on true`;
}

export type GameSummaryRow = {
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
};

export const toGameSummary = (row: GameSummaryRow): GameSummary => ({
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
});

export function pageQuery(
  where: SQL,
  context: { bggUsername: string },
  options: Pick<SearchOptions, "sort" | "direction" | "limit" | "offset">,
) {
  const direction = sql.raw(options.direction === "asc" ? "asc" : "desc");
  return sql`
    select ${GAME_SUMMARY_COLUMNS}
    from bgg.games g
    ${gameSummaryJoins(context)}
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
  search?: string | undefined;
  sort: Sort;
  direction: Direction;
  limit: number;
  offset: number;
};

export async function searchGames(transaction: Transaction, options: SearchOptions) {
  const { context, where } = await compileWhereFor(transaction, options.filter, options.search);
  const [totalRow] = await transaction.execute<{ total: number }>(countQuery(where));

  const rows = await transaction.execute<GameSummaryRow>(pageQuery(where, context, options));
  const games = rows.map(toGameSummary);
  return { total: totalRow?.total ?? 0, games };
}

/**
 * Picks one game from all matches, not from a page. Only the picked row gets the joins of the
 * summary, so the cost is that of the filter plus a sort of one random number per match.
 */
export async function pickRandomGame(
  transaction: Transaction,
  filter: FilterDefinition | undefined,
  search?: string,
) {
  const { context, where } = await compileWhereFor(transaction, filter, search);
  const [row] = await transaction.execute<GameSummaryRow>(sql`
    select ${GAME_SUMMARY_COLUMNS}
    from (
      select g.* from bgg.games g where ${where} order by random() limit 1
    ) g
    ${gameSummaryJoins(context)}
  `);
  return row ? toGameSummary(row) : null;
}

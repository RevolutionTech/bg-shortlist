import { type SQL, sql } from "drizzle-orm";
import type { CollectionStatus, CriterionNode, ResolvedGroup, ResolvedNode } from "./definition";

export type CompileContext = {
  /** The BGG account whose collection, plays and tags the criteria read. */
  bggUsername: string;
  /** The number of votes a player count poll needs before it counts. */
  sufficientVotes: number;
};

// Column names come from this fixed map and never from the request.
const STATUS_COLUMNS: Record<CollectionStatus, SQL> = {
  own: sql.raw("ci.own"),
  prev_owned: sql.raw("ci.prev_owned"),
  for_trade: sql.raw("ci.for_trade"),
  want: sql.raw("ci.want"),
  want_to_play: sql.raw("ci.want_to_play"),
  want_to_buy: sql.raw("ci.want_to_buy"),
  wishlist: sql.raw("ci.wishlist"),
  preordered: sql.raw("ci.preordered"),
};

const joinWith = (separator: string, parts: SQL[]) => sql.join(parts, sql.raw(separator));
const list = (values: readonly (string | number)[]) =>
  sql`(${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )})`;
const distinct = <Value>(values: readonly Value[]) => [...new Set(values)];

// Playing time uses the known bound for both ends when the other one is missing.
const SHORTEST_TIME = sql.raw("coalesce(g.min_playtime_minutes, g.max_playtime_minutes)");
const LONGEST_TIME = sql.raw("coalesce(g.max_playtime_minutes, g.min_playtime_minutes)");

/**
 * Compiles a filter tree to a boolean SQL expression over `bgg.games g`. Every value goes in as
 * a query parameter. A tree with no effect compiles to `true`, so every game matches.
 *
 * Each criterion expression is never NULL. A criterion on a missing value is false, so NOT of
 * it is true.
 */
export function compileFilter(root: ResolvedGroup | undefined, context: CompileContext): SQL {
  return (root && compileNode(root, context)) ?? sql`true`;
}

function compileNode(node: ResolvedNode, context: CompileContext): SQL | null {
  if (node.kind === "criterion") {
    const expression = sql`coalesce(${compileCriterion(node, context)}, false)`;
    return node.not ? sql`not ${expression}` : expression;
  }
  const children = node.children
    .map((child) => compileNode(child, context))
    .filter((child): child is SQL => child !== null);
  if (children.length === 0) return null;
  const combined = sql`(${joinWith(node.operator === "and" ? " and " : " or ", children)})`;
  return node.not ? sql`not ${combined}` : combined;
}

function organizerItems(context: CompileContext, extra?: SQL) {
  return sql`from bgg.collection_items ci
    where ci.bgg_id = g.bgg_id and ci.username = ${context.bggUsername}${extra ? sql` and ${extra}` : sql``}`;
}

function compileCriterion(node: CriterionNode, context: CompileContext): SQL {
  switch (node.criterion) {
    case "gameType":
      return sql`g.type::text in ${list(distinct(node.match.values))}`;

    case "collectionStatus": {
      const statuses = distinct(node.match.values).map((status) => STATUS_COLUMNS[status]);
      if (node.match.type === "isOneOf") {
        return sql`exists (select 1 ${organizerItems(context, sql`(${joinWith(" or ", statuses)})`)})`;
      }
      const eachStatus = statuses.map(
        (status) => sql`exists (select 1 ${organizerItems(context, status)})`,
      );
      return sql`(${joinWith(" and ", eachStatus)})`;
    }

    case "mechanic":
      return compileLinkedIds(
        sql.raw("bgg.game_mechanics"),
        sql.raw("mechanic_id"),
        node.match.values,
        node.match.type === "hasAllOf",
      );

    case "family":
      return compileLinkedIds(
        sql.raw("bgg.game_families"),
        sql.raw("family_id"),
        node.match.values,
        node.match.type === "hasAllOf",
      );

    case "collection":
      return compileLinkedIds(
        sql.raw("where_to_play.collection_games"),
        sql.raw("collection_id"),
        node.match.values,
        node.match.type === "isInAllOf",
      );

    case "yearPublished": {
      const match = node.match;
      switch (match.type) {
        case "equals":
          return sql`g.year_published = ${match.year}::integer`;
        case "before":
          return sql`g.year_published < ${match.year}::integer`;
        case "after":
          return sql`g.year_published > ${match.year}::integer`;
        case "between":
          return sql`g.year_published between ${match.from}::integer and ${match.to}::integer`;
      }
      break;
    }

    case "playingTime": {
      const match = node.match;
      switch (match.type) {
        case "fitsWithin":
          return sql`${LONGEST_TIME} <= ${match.minutes}::integer`;
        case "overlaps":
          return sql`${SHORTEST_TIME} <= ${match.to}::integer and ${LONGEST_TIME} >= ${match.from}::integer`;
        case "between":
          return sql`${SHORTEST_TIME} >= ${match.from}::integer and ${LONGEST_TIME} <= ${match.to}::integer`;
      }
      break;
    }

    case "inventoryLocation": {
      const match = node.match;
      if (match.type === "isOneOf") {
        return sql`exists (select 1 ${organizerItems(context, sql`ci.inventory_location in ${list(distinct(match.values))}`)})`;
      }
      return sql`exists (select 1 ${organizerItems(context)})
        and not exists (select 1 ${organizerItems(context, sql`ci.inventory_location is not null`)})`;
    }

    case "playCount":
      return compilePlayCount(node.match, playCountSubquery(context));

    case "playCountAtLocation":
      return compilePlayCount(node.match, playCountSubquery(context, node.location));

    case "officialPlayerCount": {
      const match = node.match;
      switch (match.type) {
        case "supports":
          return sql`g.min_players <= ${match.players}::integer and g.max_players >= ${match.players}::integer`;
        case "supportsAllOf":
          return sql`g.min_players <= ${match.from}::integer and g.max_players >= ${match.to}::integer`;
        case "exactly":
          return sql`g.min_players = ${match.from}::integer and g.max_players = ${match.to}::integer`;
      }
      break;
    }

    case "recommendedPlayerCount":
      return compilePoll(
        node.players,
        node.insufficientData === "include",
        sql`pv.not_recommended_votes * 100 < 15 * (pv.best_votes + pv.recommended_votes + pv.not_recommended_votes)`,
        context,
      );

    case "bestPlayerCount":
      return compilePoll(
        node.players,
        node.insufficientData === "include",
        sql`pv.best_votes > pv.recommended_votes and pv.best_votes > pv.not_recommended_votes`,
        context,
      );

    case "tags": {
      const values = distinct(node.match.values);
      const taggedWith = (tags: readonly string[]) =>
        sql`from bgg.game_tags gt
          where gt.bgg_id = g.bgg_id and gt.username = ${context.bggUsername} and gt.tag in ${list(tags)}`;
      switch (node.match.type) {
        case "hasAnyOf":
          return sql`exists (select 1 ${taggedWith(values)})`;
        case "hasAllOf":
          return sql`(select count(distinct gt.tag) ${taggedWith(values)}) = ${values.length}::integer`;
        case "hasNone":
          // A game with no tags at all matches, because the tags are not complete yet.
          return sql`not exists (select 1 ${taggedWith(values)})`;
      }
      break;
    }
  }
  throw new Error("Unreachable: every criterion is handled above.");
}

function compileLinkedIds(table: SQL, column: SQL, ids: readonly number[], mustHaveAll: boolean) {
  const wanted = distinct(ids);
  const matching = sql`from ${table} link where link.bgg_id = g.bgg_id and link.${column} in ${list(wanted)}`;
  if (!mustHaveAll) return sql`exists (select 1 ${matching})`;
  return sql`(select count(distinct link.${column}) ${matching}) = ${wanted.length}::integer`;
}

function playCountSubquery(context: CompileContext, location?: string) {
  const locationCondition = location === undefined ? sql`` : sql` and p.location = ${location}`;
  return sql`coalesce((select sum(p.quantity) from bgg.plays p
    where p.bgg_id = g.bgg_id and p.username = ${context.bggUsername}${locationCondition}), 0)`;
}

function compilePlayCount(
  match: Extract<CriterionNode, { criterion: "playCount" }>["match"],
  count: SQL,
): SQL {
  switch (match.type) {
    case "equals":
      return sql`${count} = ${match.count}::bigint`;
    case "atLeast":
      return sql`${count} >= ${match.count}::bigint`;
    case "atMost":
      return sql`${count} <= ${match.count}::bigint`;
    case "between":
      return sql`${count} between ${match.from}::bigint and ${match.to}::bigint`;
    case "played":
      return sql`${count} >= 1`;
    case "notPlayed":
      return sql`${count} = 0`;
  }
}

// The poll row for a player count is the plain row if it exists. Otherwise it is the "N+" row
// with the largest N below the player count.
function compilePoll(
  players: number,
  includeInsufficientData: boolean,
  rule: SQL,
  context: CompileContext,
): SQL {
  const whenInsufficient = sql.raw(includeInsufficientData ? "true" : "false");
  return sql`coalesce((
    select case
      when pv.best_votes + pv.recommended_votes + pv.not_recommended_votes >= ${context.sufficientVotes}::integer
        then ${rule}
      else ${whenInsufficient}
    end
    from bgg.player_count_votes pv
    where pv.bgg_id = g.bgg_id
      and ((not pv.is_plus and pv.player_count = ${players}::integer)
        or (pv.is_plus and pv.player_count < ${players}::integer))
    order by pv.is_plus, pv.player_count desc
    limit 1
  ), ${whenInsufficient})`;
}

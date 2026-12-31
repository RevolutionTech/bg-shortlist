import { type SQL, sql } from "drizzle-orm";
import type { Transaction } from "../db/roles";
import type { FilterDefinition } from "../filters/definition";
import { compileWhereFor } from "../games/search";

export type FilterOptions = {
  publishers: { id: number; name: string }[];
  categories: { id: number; name: string }[];
  mechanics: { id: number; name: string }[];
  families: { id: number; name: string }[];
  inventoryLocations: string[];
  playLocations: string[];
  tags: string[];
  collections: {
    id: number;
    name: string;
    kind: "cafe" | "convention" | "individual";
    location: string | null;
  }[];
};

async function readBggUsername(transaction: Transaction) {
  const [settings] = await transaction.execute<{ bgg_username: string }>(
    sql`select bgg_username from bg_shortlist.settings`,
  );
  if (!settings) throw new Error("The settings row is missing.");
  return settings.bgg_username;
}

/**
 * The values that the filter pickers offer: only values that exist in the synced data. Text
 * values are exact. Different spellings are different values. Empty values are left out.
 */
export async function listFilterOptions(transaction: Transaction): Promise<FilterOptions> {
  const bggUsername = await readBggUsername(transaction);

  const publishers = await transaction.execute<{ id: number; name: string }>(
    sql`select id::integer as id, name from bgg.publishers order by name, id`,
  );
  const categories = await transaction.execute<{ id: number; name: string }>(
    sql`select id::integer as id, name from bgg.categories order by name, id`,
  );
  const mechanics = await transaction.execute<{ id: number; name: string }>(
    sql`select id::integer as id, name from bgg.mechanics order by name, id`,
  );
  const families = await transaction.execute<{ id: number; name: string }>(
    sql`select id::integer as id, name from bgg.families order by name, id`,
  );
  const collections = await transaction.execute<FilterOptions["collections"][number]>(
    sql`select id::integer as id, name, kind::text as kind, location
      from where_to_play.collections order by name, id`,
  );
  const inventoryLocations = await transaction.execute<{ value: string }>(sql`
    select distinct inventory_location as value from bgg.collection_items
    where username = ${bggUsername} and btrim(inventory_location) <> ''
    order by value`);
  const playLocations = await transaction.execute<{ value: string }>(sql`
    select distinct location as value from bgg.plays
    where username = ${bggUsername} and btrim(location) <> ''
    order by value`);
  const tags = await transaction.execute<{ value: string }>(sql`
    select distinct tag as value from bgg.game_tags
    where username = ${bggUsername} and btrim(tag) <> ''
    order by value`);

  return {
    publishers: [...publishers],
    categories: [...categories],
    mechanics: [...mechanics],
    families: [...families],
    collections: [...collections],
    inventoryLocations: inventoryLocations.map((row) => row.value),
    playLocations: playLocations.map((row) => row.value),
    tags: tags.map((row) => row.value),
  };
}

export const AVAILABLE_OPTIONS = [
  "primaryPublisher",
  "category",
  "mechanic",
  "family",
  "inventoryLocation",
  "playLocation",
  "tag",
  "collection",
] as const;
export type AvailableOption = (typeof AVAILABLE_OPTIONS)[number];

// The query text comes from this fixed map and never from the request. Each query counts the
// games that match `where`, for each value of the option.
const COUNT_QUERIES: Record<AvailableOption, (where: SQL, bggUsername: string) => SQL> = {
  primaryPublisher: (where) => sql`
    select g.primary_publisher_id as value, count(*)::integer as game_count
    from bgg.games g
    where g.primary_publisher_id is not null and ${where} group by g.primary_publisher_id`,
  category: (where) => sql`
    select gc.category_id as value, count(*)::integer as game_count
    from bgg.games g join bgg.game_categories gc on gc.bgg_id = g.bgg_id
    where ${where} group by gc.category_id`,
  mechanic: (where) => sql`
    select gm.mechanic_id as value, count(*)::integer as game_count
    from bgg.games g join bgg.game_mechanics gm on gm.bgg_id = g.bgg_id
    where ${where} group by gm.mechanic_id`,
  family: (where) => sql`
    select gf.family_id as value, count(*)::integer as game_count
    from bgg.games g join bgg.game_families gf on gf.bgg_id = g.bgg_id
    where ${where} group by gf.family_id`,
  collection: (where) => sql`
    select cg.collection_id::integer as value, count(*)::integer as game_count
    from bgg.games g join where_to_play.collection_games cg on cg.bgg_id = g.bgg_id
    where ${where} group by cg.collection_id`,
  inventoryLocation: (where, bggUsername) => sql`
    select ci.inventory_location as value, count(distinct g.bgg_id)::integer as game_count
    from bgg.games g join bgg.collection_items ci on ci.bgg_id = g.bgg_id
    where ci.username = ${bggUsername} and btrim(ci.inventory_location) <> '' and ${where}
    group by ci.inventory_location`,
  playLocation: (where, bggUsername) => sql`
    select p.location as value, count(distinct g.bgg_id)::integer as game_count
    from bgg.games g join bgg.plays p on p.bgg_id = g.bgg_id
    where p.username = ${bggUsername} and btrim(p.location) <> '' and ${where}
    group by p.location`,
  tag: (where, bggUsername) => sql`
    select gt.tag as value, count(distinct g.bgg_id)::integer as game_count
    from bgg.games g join bgg.game_tags gt on gt.bgg_id = g.bgg_id
    where gt.username = ${bggUsername} and btrim(gt.tag) <> '' and ${where}
    group by gt.tag`,
};

export type AvailableValue = { value: string | number; gameCount: number };

/** The values of one option that give at least one game among the games that match. */
export async function listAvailableValues(
  transaction: Transaction,
  input: {
    option: AvailableOption;
    filter?: FilterDefinition | undefined;
    search?: string | undefined;
  },
): Promise<AvailableValue[]> {
  const { context, where } = await compileWhereFor(transaction, input.filter, input.search);
  const rows = await transaction.execute<{ value: string | number; game_count: number }>(sql`
    select counted.value, counted.game_count
    from (${COUNT_QUERIES[input.option](where, context.bggUsername)}) counted
    order by counted.game_count desc, counted.value`);
  return rows.map((row) => ({ value: row.value, gameCount: row.game_count }));
}

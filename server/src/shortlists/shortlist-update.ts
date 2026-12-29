import { sql } from "drizzle-orm";
import type { Transaction } from "../db/roles";
import { shortlists } from "../db/schema";
import { collectReferencedFilterIds } from "../filters/resolve-references";
import { getSavedFilter } from "../filters/saved-filters";
import { compileWhereFor } from "../games/search";
import { MAX_SHORTLIST_GAMES, notFound, tooManyGames } from "./errors";
import {
  countActiveGames,
  findShortlist,
  lockChangeableShortlist,
  readStoredDefinition,
  type ShortlistRecord,
} from "./shortlist-record";

export type GameChange = { bggId: number; name: string };

export type FilterDiff = { adds: GameChange[]; removes: GameChange[] };

export type UpdateCheck =
  | { updateAvailable: false }
  | {
      updateAvailable: true;
      adds: GameChange[];
      removes: GameChange[];
      /** The size of the list after the update. */
      resultCount: number;
    };

/** The filter that the list follows. A shortlist with a source follows the current source. */
async function currentDefinition(transaction: Transaction, shortlist: ShortlistRecord) {
  if (shortlist.sourceFilterId === null) return readStoredDefinition(shortlist);
  const source = await getSavedFilter(transaction, shortlist.sourceFilterId);
  return source ? source.definition : readStoredDefinition(shortlist);
}

const uuidValues = (ids: string[]) =>
  sql.join(
    ids.map((id) => sql`(${id}::uuid)`),
    sql`, `,
  );

/**
 * A cheap test that runs before the diff. The filter data changed when the source filter, or a
 * saved filter that it refers to at any depth, has a newer definition than the last update.
 * The BGG data changed when a sync run succeeded after the last update.
 */
async function mayHaveChanged(transaction: Transaction, shortlist: ShortlistRecord) {
  const rootIds =
    shortlist.sourceFilterId === null
      ? collectReferencedFilterIds(readStoredDefinition(shortlist))
      : [shortlist.sourceFilterId];

  const [row] = await transaction.execute<{ changed: boolean }>(sql`
    with recursive start(id) as (
      select id from (values ${rootIds.length > 0 ? uuidValues(rootIds) : sql`(null::uuid)`}) as v(id)
      where id is not null
    ),
    walk(id) as (
      select id from start
      union
      select fr.referenced_filter_id
      from walk join bg_shortlist.filter_references fr on fr.filter_id = walk.id
    )
    select (
      exists (
        select 1 from bg_shortlist.saved_filters f
        join walk on walk.id = f.id
        join bg_shortlist.shortlists s on s.id = ${shortlist.id}::uuid
        where f.definition_updated_at > s.filter_applied_at
      )
      or exists (
        select 1 from bgg.sync_runs r
        join bg_shortlist.shortlists s on s.id = ${shortlist.id}::uuid
        where r.status = 'succeeded' and r.finished_at > s.filter_applied_at
      )
    ) as changed
  `);
  return row?.changed ?? false;
}

/**
 * What the organizer did by hand wins over the filter. Games that the organizer removed stay
 * out, and games that the organizer added stay, even when the filter does not match them. A game
 * that an earlier update removed comes back when it matches again.
 */
async function computeDiff(
  transaction: Transaction,
  shortlist: ShortlistRecord,
): Promise<FilterDiff> {
  const definition = await currentDefinition(transaction, shortlist);
  const { where } = await compileWhereFor(transaction, definition);

  const adds = await transaction.execute<{ bgg_id: number; name: string }>(sql`
    select g.bgg_id, g.name
    from bgg.games g
    where ${where} and not exists (
      select 1 from bg_shortlist.shortlist_games sg
      where sg.shortlist_id = ${shortlist.id}::uuid and sg.bgg_id = g.bgg_id
        and (sg.is_active or sg.removed_by = 'organizer')
    )
    order by g.name, g.bgg_id
  `);
  const removes = await transaction.execute<{ bgg_id: number; name: string }>(sql`
    select g.bgg_id, g.name
    from bg_shortlist.shortlist_games sg
    join bgg.games g on g.bgg_id = sg.bgg_id
    where sg.shortlist_id = ${shortlist.id}::uuid and sg.is_active and sg.added_by = 'filter'
      and not (${where})
    order by g.name, g.bgg_id
  `);
  const change = (row: { bgg_id: number; name: string }) => ({
    bggId: row.bgg_id,
    name: row.name,
  });
  return { adds: adds.map(change), removes: removes.map(change) };
}

export async function checkForUpdate(transaction: Transaction, id: string): Promise<UpdateCheck> {
  const shortlist = await findShortlist(transaction, id);
  if (!shortlist) throw notFound();
  if (shortlist.phase === "past") return { updateAvailable: false };
  if (!(await mayHaveChanged(transaction, shortlist))) return { updateAvailable: false };

  const { adds, removes } = await computeDiff(transaction, shortlist);
  if (adds.length === 0 && removes.length === 0) return { updateAvailable: false };
  const activeCount = await countActiveGames(transaction, id);
  return {
    updateAvailable: true,
    adds,
    removes,
    resultCount: activeCount + adds.length - removes.length,
  };
}

/**
 * Applies the diff that is true now, not the one that the organizer saw, because the lock makes
 * the check and the change one step. The shortlist then follows the current filter.
 */
export async function applyUpdate(transaction: Transaction, id: string) {
  const shortlist = await lockChangeableShortlist(transaction, id);
  const { adds, removes } = await computeDiff(transaction, shortlist);

  const resultCount = (await countActiveGames(transaction, id)) + adds.length - removes.length;
  if (resultCount > MAX_SHORTLIST_GAMES) throw tooManyGames(resultCount, 409);

  if (removes.length > 0) {
    await transaction.execute(sql`
      update bg_shortlist.shortlist_games
      set is_active = false, removed_by = 'filter', changed_at = now()
      where shortlist_id = ${id}::uuid and is_active
        and bgg_id in (${sql.join(
          removes.map((game) => sql`${game.bggId}::integer`),
          sql`, `,
        )})
    `);
  }
  if (adds.length > 0) {
    await transaction.execute(sql`
      insert into bg_shortlist.shortlist_games (shortlist_id, bgg_id, added_by)
      values ${sql.join(
        adds.map((game) => sql`(${id}::uuid, ${game.bggId}::integer, 'filter')`),
        sql`, `,
      )}
      on conflict (shortlist_id, bgg_id)
      do update set is_active = true, added_by = 'filter', removed_by = null, changed_at = now()
    `);
  }

  const definition = await currentDefinition(transaction, shortlist);
  await transaction
    .update(shortlists)
    .set({ filterDefinition: definition, filterAppliedAt: sql`now()` })
    .where(sql`${shortlists.id} = ${id}::uuid`);

  return { added: adds.length, removed: removes.length };
}

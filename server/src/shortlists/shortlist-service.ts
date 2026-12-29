import { sql } from "drizzle-orm";
import type { Transaction } from "../db/roles";
import { shortlists } from "../db/schema";
import type { FilterDefinition } from "../filters/definition";
import { unknownFilter } from "../filters/errors";
import { getSavedFilter } from "../filters/saved-filters";
import {
  compileWhereFor,
  countGames,
  GAME_SUMMARY_COLUMNS,
  type GameSummary,
  type GameSummaryRow,
  gameSummaryJoins,
  readContext,
  SORT_EXPRESSIONS,
  toGameSummary,
} from "../games/search";
import type { Direction, Sort } from "../games/sorts";
import {
  alreadyInShortlist,
  alreadyOpen,
  endBeforeStart,
  gameNotFound,
  MAX_SHORTLIST_GAMES,
  notFound,
  tooManyGames,
} from "./errors";
import {
  countActiveGames,
  findShortlist,
  lockChangeableShortlist,
  type Phase,
} from "./shortlist-record";

export type ShortlistSource = { savedFilterId: string } | { filter: FilterDefinition };

export type ShortlistDetails = {
  name: string;
  startDate: string;
  endDate: string;
  location: string | null;
  note: string | null;
};

export type ShortlistListItem = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  location: string | null;
  phase: Phase;
  gameCount: number;
  participantCount: number;
  createdAt: string;
};

export type ShortlistSort = Sort | "votes";

export async function listShortlists(transaction: Transaction): Promise<ShortlistListItem[]> {
  const rows = await transaction.execute<{
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    location: string | null;
    phase: Phase;
    game_count: number;
    participant_count: number;
    created_at: Date;
  }>(sql`
    select s.id, s.name, s.start_date::text, s.end_date::text, s.location, p.phase,
      (select count(*) from bg_shortlist.shortlist_games sg
        where sg.shortlist_id = s.id and sg.is_active)::integer as game_count,
      (select count(*) from bg_shortlist.participants pa
        where pa.shortlist_id = s.id)::integer as participant_count,
      s.created_at
    from bg_shortlist.shortlists s,
      lateral (select bg_shortlist.shortlist_phase(s.status, s.end_date) as phase) p
    order by
      case p.phase when 'open' then 0 when 'draft' then 1 else 2 end,
      case when p.phase = 'past' then null else s.start_date end asc,
      case when p.phase = 'past' then s.start_date else null end desc,
      s.name, s.id
  `);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    location: row.location,
    phase: row.phase,
    gameCount: row.game_count,
    participantCount: row.participant_count,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

async function resolveSourceDefinition(transaction: Transaction, source: ShortlistSource) {
  if ("filter" in source) return { sourceFilterId: null, definition: source.filter };
  const saved = await getSavedFilter(transaction, source.savedFilterId);
  if (!saved) throw unknownFilter([source.savedFilterId]);
  return { sourceFilterId: saved.id, definition: saved.definition };
}

/**
 * Creates a shortlist with a copy of the games that the filter matches now. A later change to
 * the filter or to the BGG data does not change the list by itself.
 */
export async function createShortlist(
  transaction: Transaction,
  input: ShortlistDetails & { source: ShortlistSource },
) {
  if (input.endDate < input.startDate) throw endBeforeStart();
  const { sourceFilterId, definition } = await resolveSourceDefinition(transaction, input.source);
  const { where } = await compileWhereFor(transaction, definition);

  const matching = await countGames(transaction, definition);
  if (matching > MAX_SHORTLIST_GAMES) throw tooManyGames(matching, 400);

  const [created] = await transaction
    .insert(shortlists)
    .values({
      name: input.name,
      startDate: input.startDate,
      endDate: input.endDate,
      location: input.location,
      note: input.note,
      sourceFilterId,
      filterDefinition: definition,
    })
    .returning({ id: shortlists.id });
  if (!created) throw new Error("The insert returned no row.");

  await transaction.execute(sql`
    insert into bg_shortlist.shortlist_games (shortlist_id, bgg_id, added_by)
    select ${created.id}::uuid, g.bgg_id, 'filter' from bgg.games g where ${where}
  `);

  const shortlist = await findShortlist(transaction, created.id);
  if (!shortlist) throw new Error("The new shortlist is missing.");
  return {
    id: shortlist.id,
    shareToken: shortlist.shareToken,
    name: shortlist.name,
    startDate: shortlist.startDate,
    endDate: shortlist.endDate,
    location: shortlist.location,
    note: shortlist.note,
    phase: shortlist.phase,
    gameCount: matching,
  };
}

export type ShortlistVoter = { participantId: string; name: string; color: string };

export type ShortlistGame = GameSummary & {
  addedBy: "filter" | "organizer";
  upCount: number;
  downCount: number;
  score: number;
  upVoters: ShortlistVoter[];
  downVoters: ShortlistVoter[];
};

export async function getShortlistDetail(
  transaction: Transaction,
  id: string,
  order: { sort: ShortlistSort; direction: Direction },
) {
  const shortlist = await findShortlist(transaction, id);
  if (!shortlist) return null;
  const context = await readContext(transaction);

  const direction = sql.raw(order.direction === "asc" ? "asc" : "desc");
  // The best score comes first. On a tie, fewer thumbs down come first. The direction reverses both.
  const oppositeDirection = sql.raw(order.direction === "asc" ? "desc" : "asc");
  const orderBy =
    order.sort === "votes"
      ? sql`(v.up_count - v.down_count) ${direction}, v.down_count ${oppositeDirection}`
      : sql`${SORT_EXPRESSIONS[order.sort]} ${direction} nulls last`;
  const gameRows = await transaction.execute<
    GameSummaryRow & { added_by: string; up_count: number; down_count: number }
  >(
    sql`
      select ${GAME_SUMMARY_COLUMNS}, sg.added_by, v.up_count, v.down_count
      from bg_shortlist.shortlist_games sg
      join bgg.games g on g.bgg_id = sg.bgg_id
      ${gameSummaryJoins(context)}
      left join lateral (
        select
          (count(*) filter (where vo.vote = 1))::integer as up_count,
          (count(*) filter (where vo.vote = -1))::integer as down_count
        from bg_shortlist.votes vo
        join bg_shortlist.participants pa on pa.id = vo.participant_id
        where pa.shortlist_id = sg.shortlist_id and vo.bgg_id = sg.bgg_id
      ) v on true
      where sg.shortlist_id = ${id}::uuid and sg.is_active
      order by ${orderBy}, g.name asc, g.bgg_id asc
    `,
  );

  // A vote on a game that left the shortlist stays hidden: only active games join in.
  const voterRows = await transaction.execute<{
    bgg_id: number;
    vote: number;
    participant_id: string;
    name: string;
    color: string;
  }>(sql`
    select vo.bgg_id, vo.vote, pa.id as participant_id, pa.name, pa.color
    from bg_shortlist.votes vo
    join bg_shortlist.participants pa on pa.id = vo.participant_id
    join bg_shortlist.shortlist_games sg
      on sg.shortlist_id = pa.shortlist_id and sg.bgg_id = vo.bgg_id and sg.is_active
    where pa.shortlist_id = ${id}::uuid
    order by pa.created_at, pa.id
  `);
  const upVotersByGame = new Map<number, ShortlistVoter[]>();
  const downVotersByGame = new Map<number, ShortlistVoter[]>();
  for (const row of voterRows) {
    const votersByGame = row.vote === 1 ? upVotersByGame : downVotersByGame;
    const voters = votersByGame.get(row.bgg_id) ?? [];
    voters.push({ participantId: row.participant_id, name: row.name, color: row.color });
    votersByGame.set(row.bgg_id, voters);
  }

  const participantRows = await transaction.execute<{
    id: string;
    name: string;
    color: string;
    responded: boolean;
  }>(sql`
    select pa.id, pa.name, pa.color,
      exists (
        select 1 from bg_shortlist.votes vo
        join bg_shortlist.shortlist_games sg
          on sg.shortlist_id = pa.shortlist_id and sg.bgg_id = vo.bgg_id and sg.is_active
        where vo.participant_id = pa.id
      ) as responded
    from bg_shortlist.participants pa
    where pa.shortlist_id = ${id}::uuid
    order by pa.created_at, pa.id
  `);

  const sourceFilter = shortlist.sourceFilterId
    ? await getSavedFilter(transaction, shortlist.sourceFilterId)
    : null;

  const games: ShortlistGame[] = gameRows.map((row) => ({
    ...toGameSummary(row),
    addedBy: row.added_by as ShortlistGame["addedBy"],
    upCount: row.up_count,
    downCount: row.down_count,
    score: row.up_count - row.down_count,
    upVoters: upVotersByGame.get(row.bgg_id) ?? [],
    downVoters: downVotersByGame.get(row.bgg_id) ?? [],
  }));

  return {
    id: shortlist.id,
    shareToken: shortlist.shareToken,
    name: shortlist.name,
    startDate: shortlist.startDate,
    endDate: shortlist.endDate,
    location: shortlist.location,
    note: shortlist.note,
    phase: shortlist.phase,
    sourceFilter: sourceFilter ? { id: sourceFilter.id, name: sourceFilter.name } : null,
    games,
    participants: participantRows.map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color,
      responded: row.responded,
    })),
  };
}

export type ShortlistChanges = {
  name?: string;
  startDate?: string;
  endDate?: string;
  location?: string | null;
  note?: string | null;
};

export async function updateShortlistDetails(
  transaction: Transaction,
  id: string,
  changes: ShortlistChanges,
) {
  const current = await lockChangeableShortlist(transaction, id);
  const startDate = changes.startDate ?? current.startDate;
  const endDate = changes.endDate ?? current.endDate;
  if (endDate < startDate) throw endBeforeStart();

  await transaction
    .update(shortlists)
    .set({
      ...(changes.name === undefined ? {} : { name: changes.name }),
      startDate,
      endDate,
      ...(changes.location === undefined ? {} : { location: changes.location }),
      ...(changes.note === undefined ? {} : { note: changes.note }),
    })
    .where(sql`${shortlists.id} = ${id}::uuid`);
}

export async function openShortlist(transaction: Transaction, id: string) {
  const current = await lockChangeableShortlist(transaction, id);
  if (current.phase !== "draft") throw alreadyOpen();
  await transaction
    .update(shortlists)
    .set({ status: "open" })
    .where(sql`${shortlists.id} = ${id}::uuid`);
}

export async function deleteShortlist(transaction: Transaction, id: string) {
  const deleted = await transaction
    .delete(shortlists)
    .where(sql`${shortlists.id} = ${id}::uuid`)
    .returning({ id: shortlists.id });
  if (deleted.length === 0) throw notFound();
}

/**
 * Adds a game by hand. A game that left the list comes back, and its old marks show again,
 * because the marks are never deleted.
 */
export async function addGame(transaction: Transaction, id: string, bggId: number) {
  await lockChangeableShortlist(transaction, id);

  const [game] = await transaction.execute<{ bgg_id: number }>(
    sql`select bgg_id from bgg.games where bgg_id = ${bggId}::integer`,
  );
  if (!game) throw gameNotFound();

  const [existing] = await transaction.execute<{ is_active: boolean }>(sql`
    select is_active from bg_shortlist.shortlist_games
    where shortlist_id = ${id}::uuid and bgg_id = ${bggId}::integer
  `);
  if (existing?.is_active) throw alreadyInShortlist();

  const activeCount = await countActiveGames(transaction, id);
  if (activeCount >= MAX_SHORTLIST_GAMES) throw tooManyGames(activeCount, 409);

  await transaction.execute(sql`
    insert into bg_shortlist.shortlist_games (shortlist_id, bgg_id, added_by)
    values (${id}::uuid, ${bggId}::integer, 'organizer')
    on conflict (shortlist_id, bgg_id)
    do update set is_active = true, added_by = 'organizer', removed_by = null, changed_at = now()
  `);
}

/**
 * Removing keeps the row, so the marks of participants wait for the game to come back. The row
 * also tells an update from the filter that the organizer does not want this game.
 */
export async function removeGame(transaction: Transaction, id: string, bggId: number) {
  await lockChangeableShortlist(transaction, id);
  const removed = await transaction.execute<{ bgg_id: number }>(sql`
    update bg_shortlist.shortlist_games
    set is_active = false, removed_by = 'organizer', changed_at = now()
    where shortlist_id = ${id}::uuid and bgg_id = ${bggId}::integer and is_active
    returning bgg_id
  `);
  if (removed.length === 0) throw notFound();
}

/**
 * Removes every game that has no thumbs up now, also when it has thumbs down. The server decides,
 * not the page, so a thumbs up that came in after the page loaded keeps its game. It counts as a
 * removal by hand.
 */
export async function removeGamesWithoutThumbsUp(transaction: Transaction, id: string) {
  await lockChangeableShortlist(transaction, id);
  const removed = await transaction.execute<{ bgg_id: number }>(sql`
    update bg_shortlist.shortlist_games sg
    set is_active = false, removed_by = 'organizer', changed_at = now()
    where sg.shortlist_id = ${id}::uuid and sg.is_active and not exists (
      select 1 from bg_shortlist.votes vo
      join bg_shortlist.participants pa on pa.id = vo.participant_id
      where pa.shortlist_id = sg.shortlist_id and vo.bgg_id = sg.bgg_id and vo.vote = 1
    )
    returning sg.bgg_id
  `);
  return { removed: removed.length };
}

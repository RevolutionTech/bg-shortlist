import { sql } from "drizzle-orm";
import type { Transaction } from "../db/roles";
import { type FilterDefinition, filterDefinitionSchema } from "../filters/definition";
import { notFound, shortlistPast } from "./errors";

export type Phase = "draft" | "open" | "past";

export type ShortlistRecord = {
  id: string;
  shareToken: string;
  name: string;
  startDate: string;
  endDate: string;
  location: string | null;
  note: string | null;
  phase: Phase;
  sourceFilterId: string | null;
  filterDefinition: unknown;
};

/**
 * Reads one shortlist with its phase. With `lock`, the row stays locked until the transaction
 * ends, so changes to one shortlist run one after another and a size check cannot be raced.
 */
export async function findShortlist(
  transaction: Transaction,
  id: string,
  options: { lock?: boolean } = {},
): Promise<ShortlistRecord | null> {
  const [row] = await transaction.execute<{
    id: string;
    share_token: string;
    name: string;
    start_date: string;
    end_date: string;
    location: string | null;
    note: string | null;
    phase: Phase;
    source_filter_id: string | null;
    filter_definition: unknown;
  }>(sql`
    select s.id, s.share_token, s.name, s.start_date::text, s.end_date::text, s.location, s.note,
      bg_shortlist.shortlist_phase(s.status, s.end_date) as phase,
      s.source_filter_id, s.filter_definition
    from bg_shortlist.shortlists s
    where s.id = ${id}::uuid
    ${options.lock ? sql`for update of s` : sql``}
  `);
  if (!row) return null;
  return {
    id: row.id,
    shareToken: row.share_token,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    location: row.location,
    note: row.note,
    phase: row.phase,
    sourceFilterId: row.source_filter_id,
    filterDefinition: row.filter_definition,
  };
}

/** Locks a shortlist that the organizer may change. A Past shortlist is read-only. */
export async function lockChangeableShortlist(transaction: Transaction, id: string) {
  const shortlist = await findShortlist(transaction, id, { lock: true });
  if (!shortlist) throw notFound();
  if (shortlist.phase === "past") throw shortlistPast();
  return shortlist;
}

export function readStoredDefinition(shortlist: ShortlistRecord) {
  const parsed = filterDefinitionSchema.safeParse(shortlist.filterDefinition);
  if (!parsed.success) throw new Error("A shortlist holds a filter that is not valid.");
  return parsed.data as FilterDefinition;
}

export async function countActiveGames(transaction: Transaction, shortlistId: string) {
  const [row] = await transaction.execute<{ total: number }>(sql`
    select count(*)::integer as total from bg_shortlist.shortlist_games
    where shortlist_id = ${shortlistId}::uuid and is_active
  `);
  return row?.total ?? 0;
}

import { sql } from "drizzle-orm";
import type { Database } from "./client";

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Runs `work` in a transaction as the `bg_shortlist_organizer` role, with the token claims set.
 * A Supabase token cannot lead to this role. The server connects as the database owner, which
 * bypasses row level security, so every organizer request must use this.
 */
export function asOrganizer<Result>(
  db: Database,
  claims: Record<string, unknown>,
  work: (transaction: Transaction) => Promise<Result>,
) {
  return db.transaction(async (transaction) => {
    await transaction.execute(sql`set local role bg_shortlist_organizer`);
    await transaction.execute(
      sql`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`,
    );
    return work(transaction);
  });
}

/**
 * Runs `work` in a transaction as the `anon` role. That role can only call the participant
 * functions in the `bg_shortlist_api` schema.
 */
export function asAnon<Result>(db: Database, work: (transaction: Transaction) => Promise<Result>) {
  return db.transaction(async (transaction) => {
    await transaction.execute(sql`set local role anon`);
    return work(transaction);
  });
}

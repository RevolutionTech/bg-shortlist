import { sql } from "drizzle-orm";
import type { Transaction } from "../db/roles";

/** What the page of one game shows on top of its `GameSummary`. */
export type GameDetails = {
  bggId: number;
  description: string | null;
  /** The name of the first publisher that BGG lists, or null when it is unknown or there is none. */
  primaryPublisher: string | null;
  categories: string[];
  mechanics: string[];
  /**
   * The rows of the player count poll with enough votes, in the order of the player count. The
   * rules for best and recommended are those of the filter. With `isPlus`, the row is for more
   * than `players` players.
   */
  playerCounts: { players: number; isPlus: boolean; isBest: boolean; isRecommended: boolean }[];
};

/** The SQL function builds the answer, because the participant function returns the same one. */
export async function getGameDetails(transaction: Transaction, bggId: number) {
  const [row] = await transaction.execute<{ result: GameDetails | string | null }>(
    sql`select bg_shortlist.game_details(${bggId}::integer) as result`,
  );
  const result = row?.result ?? null;
  return (typeof result === "string" ? JSON.parse(result) : result) as GameDetails | null;
}

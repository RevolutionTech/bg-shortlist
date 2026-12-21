import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import type { ParticipantColor } from "../db/palette";
import { asAnon, type Transaction } from "../db/roles";

export type ParticipantSummary = { id: string; name: string; color: ParticipantColor };

export type GameSummary = {
  bgg_id: number;
  name: string;
  year_published: number | null;
  min_players: number | null;
  max_players: number | null;
  min_playtime_minutes: number | null;
  max_playtime_minutes: number | null;
  image_url: string | null;
  bgg_rating: number | null;
  bgg_rank: number | null;
  weight: number | null;
  my_rating: number | null;
  play_count: number;
  last_played_on: string | null;
  acquisition_date: string | null;
};

export type ShortlistView =
  | { status: "draft"; name: string }
  | {
      status: "open" | "past";
      name: string;
      start_date: string;
      end_date: string;
      location: string | null;
      note: string | null;
      games: GameSummary[];
      participants: ParticipantSummary[];
      interests: { participant_id: string; bgg_id: number }[];
      me: ParticipantSummary | null;
    };

// Drizzle's driver may hand back jsonb as text, so accept both.
function parseJson<Value>(value: unknown): Value {
  return (typeof value === "string" ? JSON.parse(value) : value) as Value;
}

async function callFunction<Value>(transaction: Transaction, query: ReturnType<typeof sql>) {
  const rows = await transaction.execute<{ result: unknown }>(query);
  return parseJson<Value>(rows[0]?.result);
}

export function getShortlist(db: Database, shareToken: string, deviceToken: string | null) {
  return asAnon(db, (transaction) =>
    callFunction<ShortlistView | null>(
      transaction,
      sql`select bg_shortlist_api.get_shortlist(${shareToken}, ${deviceToken}::text) as result`,
    ),
  );
}

export function joinShortlist(
  db: Database,
  shareToken: string,
  deviceToken: string,
  name: string,
  preferredColor: ParticipantColor | null,
) {
  return asAnon(db, (transaction) =>
    callFunction<ParticipantSummary | null>(
      transaction,
      sql`select bg_shortlist_api.join_shortlist(${shareToken}, ${deviceToken}, ${name}, ${preferredColor}::text) as result`,
    ),
  );
}

export function renameParticipant(
  db: Database,
  shareToken: string,
  deviceToken: string,
  name: string,
) {
  return asAnon(db, (transaction) =>
    callFunction<ParticipantSummary | null>(
      transaction,
      sql`select bg_shortlist_api.rename_participant(${shareToken}, ${deviceToken}, ${name}) as result`,
    ),
  );
}

export function setInterest(
  db: Database,
  shareToken: string,
  deviceToken: string,
  bggId: number,
  interested: boolean,
) {
  return asAnon(db, (transaction) =>
    callFunction<boolean>(
      transaction,
      sql`select bg_shortlist_api.set_interest(${shareToken}, ${deviceToken}, ${bggId}::integer, ${interested}::boolean) as result`,
    ),
  );
}

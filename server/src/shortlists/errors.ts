export const MAX_SHORTLIST_GAMES = 500;

export type ShortlistErrorBody =
  | { error: "not_found" }
  | { error: "game_not_found" }
  | { error: "shortlist_past" }
  | { error: "already_open" }
  | { error: "already_in_shortlist" }
  | { error: "end_before_start" }
  | { error: "too_many_games"; count: number; limit: number };

/** A refusal that the caller can fix. The status tells the route which HTTP code to send. */
export class ShortlistRefusal extends Error {
  constructor(
    readonly body: ShortlistErrorBody,
    readonly status: 400 | 404 | 409,
  ) {
    super(body.error);
  }
}

export const notFound = () => new ShortlistRefusal({ error: "not_found" }, 404);
export const gameNotFound = () => new ShortlistRefusal({ error: "game_not_found" }, 404);
export const shortlistPast = () => new ShortlistRefusal({ error: "shortlist_past" }, 409);
export const alreadyOpen = () => new ShortlistRefusal({ error: "already_open" }, 409);
export const alreadyInShortlist = () =>
  new ShortlistRefusal({ error: "already_in_shortlist" }, 409);
export const endBeforeStart = () => new ShortlistRefusal({ error: "end_before_start" }, 400);
export const tooManyGames = (count: number, status: 400 | 409) =>
  new ShortlistRefusal({ error: "too_many_games", count, limit: MAX_SHORTLIST_GAMES }, status);

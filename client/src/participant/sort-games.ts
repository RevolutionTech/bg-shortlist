import type { ShareDirection, ShareSort } from "./share-search-params";

/** The fields of a game that a sort reads. */
export type SortableGame = {
  bgg_id: number;
  name: string;
  year_published: number | null;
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

/** The thumbs of one game. The score is up minus down. */
export type Ballots = { up: number; down: number };

type SortKey = number | string | null;

function keyOf(game: SortableGame, sort: Exclude<ShareSort, "votes">): SortKey {
  switch (sort) {
    case "name":
      return game.name;
    case "year":
      return game.year_published;
    case "bggRank":
      return game.bgg_rank;
    case "bggRating":
      return game.bgg_rating;
    case "myRating":
      return game.my_rating;
    case "weight":
      return game.weight;
    case "playingTime":
      return game.max_playtime_minutes ?? game.min_playtime_minutes;
    case "playCount":
      return game.play_count;
    case "lastPlay":
      return game.last_played_on;
    case "acquisitionDate":
      return game.acquisition_date;
  }
}

const byName = (first: SortableGame, second: SortableGame) =>
  first.name.localeCompare(second.name, undefined, { sensitivity: "base" }) ||
  first.bgg_id - second.bgg_id;

/**
 * Sorts a copy of the games. A game with no value for the sort goes last in both directions.
 * Games with the same value are in name order. By votes, the best score comes first, and on a
 * tie the game with fewer thumbs down comes first. The direction reverses both.
 */
export function sortGames<Game extends SortableGame>(
  games: readonly Game[],
  ballotsOf: (game: Game) => Ballots,
  sort: ShareSort,
  direction: ShareDirection,
): Game[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...games].sort((first, second) => {
    if (sort === "votes") {
      const firstBallots = ballotsOf(first);
      const secondBallots = ballotsOf(second);
      const byScore = firstBallots.up - firstBallots.down - (secondBallots.up - secondBallots.down);
      if (byScore !== 0) return byScore * sign;
      const byDown = secondBallots.down - firstBallots.down;
      if (byDown !== 0) return byDown * sign;
      return byName(first, second);
    }
    const firstKey = keyOf(first, sort);
    const secondKey = keyOf(second, sort);
    if (firstKey === null && secondKey !== null) return 1;
    if (firstKey !== null && secondKey === null) return -1;
    if (firstKey !== null && secondKey !== null && firstKey !== secondKey) {
      const order =
        typeof firstKey === "string" && typeof secondKey === "string"
          ? firstKey.localeCompare(secondKey, undefined, { sensitivity: "base" })
          : Number(firstKey) - Number(secondKey);
      if (order !== 0) return order * sign;
    }
    return byName(first, second);
  });
}

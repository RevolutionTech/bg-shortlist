import type { Sort } from "@bg-shortlist/server/games/sorts";
import type { GameSummary } from "@/lib/queries";

export const MISSING = "—";

export const SORT_LABELS: Record<Sort, string> = {
  name: "Name",
  year: "Year",
  bggRank: "BGG rank",
  bggRating: "BGG rating",
  myRating: "My rating",
  weight: "Weight",
  playingTime: "Playing time",
  playCount: "Play count",
  lastPlay: "Last play",
  acquisitionDate: "Date acquired",
};

const orMissing = (text: string | null) => text ?? MISSING;
const decimal = (value: number | null) =>
  value === null ? null : String(Math.round(value * 10) / 10);

function range(low: number | null, high: number | null, unit: string) {
  if (low === null && high === null) return null;
  const first = low ?? high;
  const last = high ?? low;
  return first === last ? `${first} ${unit}` : `${first}–${last} ${unit}`;
}

export function playersText(game: GameSummary) {
  return orMissing(range(game.minPlayers, game.maxPlayers, "players"));
}

export function playingTimeText(game: GameSummary) {
  return orMissing(range(game.minPlaytimeMinutes, game.maxPlaytimeMinutes, "min"));
}

export function weightText(game: GameSummary) {
  return orMissing(decimal(game.weight));
}

export function ratingText(game: GameSummary) {
  return orMissing(decimal(game.bggRating));
}

export function rankText(game: GameSummary) {
  return game.bggRank === null ? MISSING : `#${game.bggRank}`;
}

export function yearText(game: GameSummary) {
  return game.yearPublished === null ? MISSING : String(game.yearPublished);
}

/** The value of the current sort, to show on the row. The name sort has none. */
export function sortValueText(game: GameSummary, sort: Sort): string | null {
  switch (sort) {
    case "name":
      return null;
    case "year":
      return yearText(game);
    case "bggRank":
      return rankText(game);
    case "bggRating":
      return ratingText(game);
    case "myRating":
      return orMissing(decimal(game.myRating));
    case "weight":
      return weightText(game);
    case "playingTime":
      return playingTimeText(game);
    case "playCount":
      return game.playCount === 1 ? "1 play" : `${game.playCount} plays`;
    case "lastPlay":
      return orMissing(game.lastPlayedOn);
    case "acquisitionDate":
      return orMissing(game.acquisitionDate);
  }
}

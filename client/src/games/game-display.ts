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

/**
 * Player counts as short text: "2, 4–6, 6+". The counts must be in ascending order. BGG uses "6+"
 * for more than 6 players.
 */
export function playerCountsText(counts: { players: number; isPlus: boolean }[]) {
  const runs: { first: number; last: number }[] = [];
  for (const { players, isPlus } of counts) {
    if (isPlus) continue;
    const run = runs.at(-1);
    if (run && players === run.last + 1) run.last = players;
    else runs.push({ first: players, last: players });
  }
  const parts = [
    ...runs.map(({ first, last }) => (first === last ? `${first}` : `${first}–${last}`)),
    ...counts.filter((count) => count.isPlus).map((count) => `${count.players}+`),
  ];
  if (parts.length === 0) return MISSING;
  const text = parts.join(", ");
  return `${text} ${text === "1" ? "player" : "players"}`;
}

/**
 * BGG descriptions can hold HTML entities such as `&#10;` and `&quot;`. The parser only decodes
 * them: `<` is escaped first, so no text becomes an element.
 */
export function descriptionText(description: string | null) {
  if (description === null) return null;
  const parsed = new DOMParser().parseFromString(description.replaceAll("<", "&lt;"), "text/html");
  const text = (parsed.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
  return text === "" ? null : text;
}

export const bggLinkFor = (bggId: number) => `https://boardgamegeek.com/boardgame/${bggId}`;

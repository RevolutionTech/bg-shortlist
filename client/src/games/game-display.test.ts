import { describe, expect, it } from "vitest";
import type { GameSummary } from "@/lib/queries";
import { playersText, playingTimeText, sortValueText } from "./game-display";

const game: GameSummary = {
  bggId: 1,
  name: "Catan",
  type: "base_game",
  yearPublished: 1995,
  imageUrl: null,
  minPlayers: 3,
  maxPlayers: 4,
  minPlaytimeMinutes: 60,
  maxPlaytimeMinutes: 120,
  bggRating: 7.14,
  bggRank: 450,
  weight: 2.3,
  myRating: null,
  playCount: 1,
  lastPlayedOn: "2024-05-05",
  acquisitionDate: null,
};

describe("game display", () => {
  it("shows the value of the current sort", () => {
    expect(sortValueText(game, "year")).toBe("1995");
    expect(sortValueText(game, "playCount")).toBe("1 play");
    expect(sortValueText(game, "lastPlay")).toBe("2024-05-05");
    expect(sortValueText(game, "bggRank")).toBe("#450");
    expect(sortValueText(game, "bggRating")).toBe("7.1");
  });

  it("shows a dash for a missing value", () => {
    expect(sortValueText(game, "myRating")).toBe("—");
    expect(sortValueText(game, "acquisitionDate")).toBe("—");
    expect(sortValueText({ ...game, yearPublished: null }, "year")).toBe("—");
  });

  it("shows no value for the name sort", () => {
    expect(sortValueText(game, "name")).toBeNull();
  });

  it("writes ranges of players and time, and uses one number when both ends are the same", () => {
    expect(playersText(game)).toBe("3–4 players");
    expect(playersText({ ...game, minPlayers: 2, maxPlayers: 2 })).toBe("2 players");
    expect(playingTimeText({ ...game, minPlaytimeMinutes: null, maxPlaytimeMinutes: 90 })).toBe(
      "90 min",
    );
    expect(playersText({ ...game, minPlayers: null, maxPlayers: null })).toBe("—");
  });
});

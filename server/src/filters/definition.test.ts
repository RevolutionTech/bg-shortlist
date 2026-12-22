import { describe, expect, it } from "vitest";
import { filterDefinitionSchema } from "./definition";

const playCountFilter = (fields: Record<string, unknown>) => ({
  version: 1,
  root: {
    kind: "group",
    operator: "and",
    not: false,
    children: [
      {
        kind: "criterion",
        not: false,
        criterion: "playCount",
        match: { type: "played" },
        ...fields,
      },
    ],
  },
});

const isValid = (fields: Record<string, unknown>) =>
  filterDefinitionSchema.safeParse(playCountFilter(fields)).success;

describe("play count definition", () => {
  it("accepts a play count with no subfilters", () => {
    expect(isValid({})).toBe(true);
  });

  it("accepts all subfilters together", () => {
    expect(
      isValid({
        location: { type: "isOneOf", values: ["Home"] },
        playedOn: { from: "2025-01-01", to: "2025-12-31" },
        players: { type: "between", from: 3, to: 5 },
      }),
    ).toBe(true);
  });

  it("accepts a date range with only one end", () => {
    expect(isValid({ playedOn: { from: "2025-01-01" } })).toBe(true);
    expect(isValid({ playedOn: { to: "2025-01-01" } })).toBe(true);
  });

  it("accepts a relative period of days", () => {
    expect(isValid({ playedOn: { type: "last", days: 30 } })).toBe(true);
    expect(isValid({ playedOn: { type: "last", days: 1 } })).toBe(true);
    expect(isValid({ playedOn: { type: "last", days: 36500 } })).toBe(true);
  });

  it("rejects a relative period with a number of days that is not 1 to 36500", () => {
    expect(isValid({ playedOn: { type: "last", days: 0 } })).toBe(false);
    expect(isValid({ playedOn: { type: "last", days: 36501 } })).toBe(false);
    expect(isValid({ playedOn: { type: "last", days: 1.5 } })).toBe(false);
    expect(isValid({ playedOn: { type: "last" } })).toBe(false);
  });

  it("rejects a relative period that also has dates", () => {
    expect(isValid({ playedOn: { type: "last", days: 30, from: "2025-01-01" } })).toBe(false);
  });

  it("rejects dates with an unknown period type", () => {
    expect(isValid({ playedOn: { type: "next", days: 30 } })).toBe(false);
    expect(isValid({ playedOn: { type: "last", from: "2025-01-01" } })).toBe(false);
  });

  it("rejects an empty list of locations", () => {
    expect(isValid({ location: { type: "isOneOf", values: [] } })).toBe(false);
  });

  it("rejects a date range with no end", () => {
    expect(isValid({ playedOn: {} })).toBe(false);
  });

  it("rejects a from date after the to date", () => {
    expect(isValid({ playedOn: { from: "2025-02-01", to: "2025-01-01" } })).toBe(false);
  });

  it("rejects text that is not a date", () => {
    expect(isValid({ playedOn: { from: "yesterday" } })).toBe(false);
  });

  it("rejects a date that does not exist", () => {
    expect(isValid({ playedOn: { from: "2025-02-30" } })).toBe(false);
  });

  it("rejects zero players", () => {
    expect(isValid({ players: { type: "equals", players: 0 } })).toBe(false);
  });

  it("rejects a player range that starts after it ends", () => {
    expect(isValid({ players: { type: "between", from: 5, to: 3 } })).toBe(false);
  });

  it("rejects the removed play count at a location", () => {
    const result = filterDefinitionSchema.safeParse({
      version: 1,
      root: {
        kind: "group",
        operator: "and",
        not: false,
        children: [
          {
            kind: "criterion",
            not: false,
            criterion: "playCountAtLocation",
            location: "Home",
            match: { type: "played" },
          },
        ],
      },
    });
    expect(result.success).toBe(false);
  });
});

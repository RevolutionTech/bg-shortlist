import { sql } from "drizzle-orm";
import type { FilterDefinition } from "../filters/definition";
import {
  createOrganizerClient,
  criterion,
  filterOf,
  type OrganizerClient,
} from "./organizer-client";
import { newDeviceToken, type TestContext } from "./test-context";

/**
 * The shortlist tests invent their own games, so a test controls exactly which games a filter
 * matches. Each group of games has its own year, so a filter on the year picks the group. The
 * IDs and years are far from the fixture games.
 */
export const GAME_ID_START = 7_000_000;
export const GAME_ID_END = 7_999_999;
export const SMALL_GROUP_YEAR = 8123;
export const FULL_GROUP_YEAR = 8125;
export const OVERFULL_GROUP_YEAR = 8126;

export const ALPHA = GAME_ID_START + 1;
export const BRAVO = GAME_ID_START + 2;
export const CHARLIE = GAME_ID_START + 3;
export const DELTA = GAME_ID_START + 4;
export const ECHO = GAME_ID_START + 5;

export const SYNC_JOB = "shortlist-test";

export const publishedIn = (year: number): FilterDefinition =>
  filterOf(criterion({ criterion: "yearPublished", match: { type: "equals", year } }));

export async function insertGame(
  context: TestContext,
  game: { bggId: number; name: string; year: number; minPlayers?: number; maxPlayers?: number },
) {
  await context.db.execute(sql`
    insert into bgg.games (bgg_id, name, year_published, min_players, max_players,
      min_playtime_minutes, max_playtime_minutes, type)
    values (${game.bggId}, ${game.name}, ${game.year}, ${game.minPlayers ?? 2},
      ${game.maxPlayers ?? 4}, 30, 60, 'base_game')
  `);
}

export async function insertManyGames(
  context: TestContext,
  options: { firstId: number; count: number; year: number },
) {
  await context.db.execute(sql`
    insert into bgg.games (bgg_id, name, year_published, type)
    select ${options.firstId} + n, 'Bulk game ' || n, ${options.year}, 'base_game'
    from generate_series(0, ${options.count - 1}) as n
  `);
}

export async function deleteTestGames(context: TestContext) {
  await context.db.execute(
    sql`delete from bgg.games where bgg_id between ${GAME_ID_START} and ${GAME_ID_END}`,
  );
  await context.db.execute(sql`delete from bgg.sync_runs where job = ${SYNC_JOB}`);
}

export async function recordSync(
  context: TestContext,
  status: "succeeded" | "failed",
  finishedAt: "now" | "long ago" = "now",
) {
  await context.db.execute(sql`
    insert into bgg.sync_runs (job, started_at, finished_at, status)
    values (${SYNC_JOB}, now(), ${finishedAt === "now" ? sql`now()` : sql`now() - interval '10 years'`}, ${status})
  `);
}

export type ShortlistBody = { id: string; shareToken: string; gameCount: number; phase: string };

export const validShortlist = {
  name: "Friday game night",
  startDate: "2999-05-01",
  endDate: "2999-05-02",
};

/** The helpers of one test file. They talk to the app as the organizer and as participants. */
export function shortlistHelpers(context: TestContext, organizer: OrganizerClient) {
  async function create(
    source: { savedFilterId: string } | { filter: FilterDefinition },
    overrides: Record<string, unknown> = {},
  ) {
    const response = await organizer.post("/api/shortlists", {
      ...validShortlist,
      source,
      ...overrides,
    });
    if (response.status !== 201) {
      throw new Error(`Create answered ${response.status}: ${await response.text()}`);
    }
    return organizer.readJson<ShortlistBody>(response);
  }

  async function createSavedFilter(name: string, definition: FilterDefinition) {
    const response = await organizer.post("/api/filters", { name, definition });
    if (response.status !== 201) {
      throw new Error(`Saving the filter answered ${response.status}: ${await response.text()}`);
    }
    return organizer.readJson<{ id: string }>(response);
  }

  async function open(shortlistId: string) {
    const response = await organizer.post(`/api/shortlists/${shortlistId}/open`);
    if (response.status !== 204) throw new Error(`Open answered ${response.status}`);
  }

  /** A participant joins through the public routes and gives a thumbs up to the games. */
  async function joinAndMark(shareToken: string, name: string, bggIds: number[]) {
    const deviceToken = newDeviceToken();
    const joined = await context.request(`/api/share/${shareToken}/participant`, {
      method: "POST",
      deviceToken,
      body: { name },
    });
    if (joined.status !== 200) throw new Error(`Join answered ${joined.status}`);
    for (const bggId of bggIds) {
      const marked = await context.request(`/api/share/${shareToken}/games/${bggId}/vote`, {
        method: "PUT",
        deviceToken,
        body: { vote: 1 },
      });
      if (marked.status !== 200) throw new Error(`Voting on ${bggId} answered ${marked.status}`);
    }
    return deviceToken;
  }

  /** A participant joins through the public routes and gives each game a vote. */
  async function joinAndVote(shareToken: string, name: string, votes: Record<number, 1 | -1>) {
    const deviceToken = newDeviceToken();
    const joined = await context.request(`/api/share/${shareToken}/participant`, {
      method: "POST",
      deviceToken,
      body: { name },
    });
    if (joined.status !== 200) throw new Error(`Join answered ${joined.status}`);
    for (const [bggId, vote] of Object.entries(votes)) {
      const voted = await context.request(`/api/share/${shareToken}/games/${bggId}/vote`, {
        method: "PUT",
        deviceToken,
        body: { vote },
      });
      if (voted.status !== 200) throw new Error(`Voting on ${bggId} answered ${voted.status}`);
    }
    return deviceToken;
  }

  async function readDetail(shortlistId: string, query = "") {
    const response = await organizer.get(`/api/shortlists/${shortlistId}${query}`);
    if (response.status !== 200) throw new Error(`Detail answered ${response.status}`);
    return organizer.readJson<DetailBody>(response);
  }

  async function activeGameIds(shortlistId: string) {
    return (await readDetail(shortlistId, "?sort=name&dir=asc")).games.map((game) => game.bggId);
  }

  async function makePast(shortlistId: string) {
    await context.db.execute(
      sql`update bg_shortlist.shortlists set status = 'open', end_date = '2000-01-02', start_date = '2000-01-01' where id = ${shortlistId}::uuid`,
    );
  }

  return {
    create,
    createSavedFilter,
    open,
    joinAndMark,
    joinAndVote,
    readDetail,
    activeGameIds,
    makePast,
    organizer,
  };
}

export type DetailBody = {
  id: string;
  shareToken: string;
  name: string;
  startDate: string;
  endDate: string;
  location: string | null;
  note: string | null;
  phase: "draft" | "open" | "past";
  sourceFilter: { id: string; name: string } | null;
  games: {
    bggId: number;
    name: string;
    addedBy: "filter" | "organizer";
    upCount: number;
    downCount: number;
    score: number;
    upVoters: { participantId: string; name: string; color: string }[];
    downVoters: { participantId: string; name: string; color: string }[];
  }[];
  participants: { id: string; name: string; color: string; responded: boolean }[];
};

export { createOrganizerClient };

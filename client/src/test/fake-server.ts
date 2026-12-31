import type { FilterDefinition } from "@bg-shortlist/server/filters/definition";
import type {
  OpenShareView,
  ShareGame,
  ShareParticipant,
  ShareView,
} from "@/lib/participant-queries";
import type {
  FilterOptions,
  FilterUsages,
  GameDetails,
  GameSummary,
  SyncStatus,
} from "@/lib/queries";
import type { ShortlistDetail, ShortlistGame, UpdateCheck } from "@/lib/shortlist-queries";
import { type RecordedRequest, stubApi } from "./render-app";

export type FakeSavedFilter = {
  id: string;
  name: string;
  definition: FilterDefinition;
  isFavourite?: boolean;
};

const NOW = "2026-01-01T00:00:00.000Z";

export const EMPTY_OPTIONS: FilterOptions = {
  publishers: [],
  categories: [],
  mechanics: [],
  families: [],
  inventoryLocations: [],
  playLocations: [],
  tags: [],
  collections: [],
};

export function makeGame(
  bggId: number,
  name: string,
  changes: Partial<GameSummary> = {},
): GameSummary {
  return {
    bggId,
    name,
    type: "base_game",
    yearPublished: 2010,
    imageUrl: null,
    minPlayers: 2,
    maxPlayers: 4,
    minPlaytimeMinutes: 30,
    maxPlaytimeMinutes: 60,
    bggRating: 7.5,
    bggRank: 100,
    weight: 2.5,
    myRating: null,
    playCount: 0,
    lastPlayedOn: null,
    acquisitionDate: null,
    ...changes,
  };
}

export type FakeShortlist = ShortlistDetail;

export function makeShortlistGame(
  game: GameSummary,
  changes: Partial<
    Pick<ShortlistGame, "upVoters" | "downVoters" | "upCount" | "downCount" | "addedBy">
  > = {},
): ShortlistGame {
  const upVoters = changes.upVoters ?? [];
  const downVoters = changes.downVoters ?? [];
  const upCount = changes.upCount ?? upVoters.length;
  const downCount = changes.downCount ?? downVoters.length;
  return {
    ...game,
    addedBy: "filter",
    upCount,
    downCount,
    score: upCount - downCount,
    upVoters,
    downVoters,
    ...changes,
  };
}

export function makeShortlist(
  id: string,
  name: string,
  changes: Partial<FakeShortlist> = {},
): FakeShortlist {
  return {
    id,
    shareToken: `token${id}`,
    name,
    startDate: "2999-05-01",
    endDate: "2999-05-02",
    location: null,
    note: null,
    phase: "draft",
    sourceFilter: null,
    games: [],
    participants: [],
    ...changes,
  };
}

export function makeShareGame(
  bggId: number,
  name: string,
  changes: Partial<ShareGame> = {},
): ShareGame {
  return {
    bgg_id: bggId,
    name,
    year_published: 2010,
    min_players: 2,
    max_players: 4,
    min_playtime_minutes: 30,
    max_playtime_minutes: 60,
    image_url: null,
    bgg_rating: 7.5,
    bgg_rank: 100,
    weight: 2.5,
    my_rating: null,
    play_count: 0,
    last_played_on: null,
    acquisition_date: null,
    up_count: changes.up_voters?.length ?? 0,
    down_count: 0,
    up_voters: [],
    my_vote: null,
    ...changes,
  };
}

export function makeShareView(changes: Partial<OpenShareView> = {}): OpenShareView {
  return {
    status: "open",
    name: "Friday game night",
    start_date: "2999-05-01",
    end_date: "2999-05-02",
    location: null,
    note: null,
    games: [],
    participants: [],
    me: null,
    ...changes,
  };
}

export type FakeServerOptions = {
  /** The share pages by share token. The fake keeps the joins and votes in memory. */
  shares?: Record<string, ShareView>;
  email?: string;
  games?: GameSummary[];
  /** The answer to a count. The default is the number of games. */
  countFor?: (body: { filter?: FilterDefinition; search?: string }) => number;
  /** The games that a search returns. The default is every game. */
  gamesFor?: (body: { filter?: FilterDefinition; search?: string }) => GameSummary[];
  /** The answer of the sync status. The default is that no sync has run. */
  syncStatus?: SyncStatus;
  /** The game of a random pick. The default takes the matching games in turn. */
  randomFor?: (matching: GameSummary[]) => GameSummary | null;
  options?: Partial<FilterOptions>;
  availableValues?: (body: {
    option: string;
    filter?: FilterDefinition;
  }) => { value: string | number; gameCount: number }[];
  savedFilters?: FakeSavedFilter[];
  usages?: Record<string, FilterUsages>;
  chips?: string[];
  shortlists?: FakeShortlist[];
  /** The details of games by BGG ID. The default is a game with no details. */
  details?: Record<number, Partial<GameDetails>>;
  /** The answer of the update check for each shortlist ID. The default is no update. */
  updates?: Record<string, UpdateCheck>;
};

type Failure = { method: string; path: RegExp; status: number; body: unknown };

/**
 * A fake of the server at the fetch boundary. It keeps saved filters and chip settings in memory,
 * so a page can save and read them again. It does not run filters. A test sets the answers
 * of counts and searches.
 */
export function startFakeServer(settings: FakeServerOptions = {}) {
  const savedFilters = (settings.savedFilters ?? []).map((filter) => ({ ...filter }));
  let chips = settings.chips ?? ["collectionStatus", "recommendedPlayerCount", "playingTime"];
  const failures: Failure[] = [];
  let nextId = 1;
  const shortlists = (settings.shortlists ?? []).map((shortlist) => ({ ...shortlist }));
  const updates = { ...settings.updates };

  const shares = new Map(
    Object.entries(settings.shares ?? {}).map(([token, view]) => [token, structuredClone(view)]),
  );
  const participantIdOfDevice = new Map<string, string>();
  const votesOfParticipants = new Map<string, 1 | -1>();
  const fakeColors = [
    "red",
    "orange",
    "yellow",
    "green",
    "cyan",
    "blue",
    "purple",
    "pink",
    "brown",
  ] as const;

  const detailsOf = (bggId: number): GameDetails => ({
    bggId,
    description: null,
    primaryPublisher: null,
    categories: [],
    mechanics: [],
    playerCounts: [],
    ...settings.details?.[bggId],
  });

  function respondToShare(
    pathname: string,
    method: string,
    request: RecordedRequest,
  ): Response | null {
    const match = pathname.match(
      /^\/api\/share\/([^/]+)(?:\/(participant)|\/games\/(\d+)(?:\/vote)?)?$/,
    );
    if (!match) return null;
    const view = shares.get(match[1] as string);
    if (!view) return Response.json({ error: "Shortlist not found." }, { status: 404 });
    const deviceToken = request.headers.get("x-device-token") ?? "";
    const body = (request.json ?? {}) as Record<string, unknown>;
    if (view.status === "draft") {
      return method === "GET"
        ? Response.json(view)
        : Response.json({ error: "Shortlist not found." }, { status: 404 });
    }
    const myId = participantIdOfDevice.get(`${match[1]}:${deviceToken}`);
    const me = view.participants.find((person) => person.id === myId) ?? null;

    if (method === "GET" && !match[2] && !match[3]) {
      const games = view.games.map((game) => ({
        ...game,
        my_vote: me
          ? (votesOfParticipants.get(`${match[1]}:${me.id}:${game.bgg_id}`) ?? null)
          : null,
      }));
      return Response.json({ ...view, games, me });
    }
    if (method === "GET" && match[3]) return Response.json(detailsOf(Number(match[3])));
    if (view.status === "past")
      return Response.json({ error: "Shortlist not found." }, { status: 404 });

    if (match[2] === "participant" && method === "POST") {
      if (me) return Response.json(me);
      const taken = new Set(view.participants.map((person) => person.color));
      const preferred = fakeColors.find((color) => color === body.preferredColor);
      const color =
        preferred && !taken.has(preferred)
          ? preferred
          : (fakeColors.find((candidate) => !taken.has(candidate)) ?? "red");
      const created: ShareParticipant = {
        id: `participant-${nextId++}`,
        name: String(body.name),
        color,
      };
      view.participants.push(created);
      participantIdOfDevice.set(`${match[1]}:${deviceToken}`, created.id);
      return Response.json(created);
    }
    if (!me) return Response.json({ error: "Shortlist not found." }, { status: 404 });
    if (match[2] === "participant" && method === "PATCH") {
      me.name = String(body.name);
      return Response.json(me);
    }
    if (match[3] && method === "PUT") {
      const bggId = Number(match[3]);
      const game = view.games.find((entry) => entry.bgg_id === bggId);
      if (!game) return Response.json({ error: "Shortlist not found." }, { status: 404 });
      const voteKey = `${match[1]}:${me.id}:${bggId}`;
      const previous = votesOfParticipants.get(voteKey);
      const vote = body.vote === 1 || body.vote === -1 ? body.vote : null;
      if (previous === 1) game.up_count -= 1;
      if (previous === -1) game.down_count -= 1;
      game.up_voters = game.up_voters.filter((voter) => voter.id !== me.id);
      if (vote === null) votesOfParticipants.delete(voteKey);
      else votesOfParticipants.set(voteKey, vote);
      if (vote === 1) {
        game.up_count += 1;
        game.up_voters.push(me);
      }
      if (vote === -1) game.down_count += 1;
      return Response.json({ vote });
    }
    return null;
  }

  let randomPickCount = 0;
  const options: FilterOptions = { ...EMPTY_OPTIONS, ...settings.options };
  const allGames = settings.games ?? [];

  const summaryOf = (filter: FakeSavedFilter) => ({
    id: filter.id,
    name: filter.name,
    createdAt: NOW,
    updatedAt: NOW,
    definitionUpdatedAt: NOW,
    isFavourite: filter.isFavourite ?? false,
  });
  const fullOf = (filter: FakeSavedFilter) => ({
    ...summaryOf(filter),
    definition: filter.definition,
  });
  const isNameTaken = (name: string, exceptId?: string) =>
    savedFilters.some(
      (filter) =>
        filter.id !== exceptId && filter.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );

  const listItemOf = (shortlist: FakeShortlist) => ({
    id: shortlist.id,
    name: shortlist.name,
    startDate: shortlist.startDate,
    endDate: shortlist.endDate,
    location: shortlist.location,
    phase: shortlist.phase,
    gameCount: shortlist.games.length,
    participantCount: shortlist.participants.length,
    createdAt: NOW,
  });

  function sortedGames(shortlist: FakeShortlist, sort: string, direction: string) {
    const sign = direction === "asc" ? 1 : -1;
    return [...shortlist.games].sort((first, second) => {
      const byScore = sort === "votes" ? (first.score - second.score) * sign : 0;
      const byDown = sort === "votes" ? (second.downCount - first.downCount) * sign : 0;
      const byName = first.name.localeCompare(second.name) * (sort === "name" ? sign : 1);
      return byScore || byDown || byName;
    });
  }

  function respondToShortlists(
    pathname: string,
    method: string,
    url: URL,
    body: Record<string, unknown>,
  ): Response | null {
    if (!pathname.startsWith("/api/shortlists")) return null;
    if (pathname === "/api/shortlists" && method === "GET") {
      return Response.json({ shortlists: shortlists.map(listItemOf) });
    }
    if (pathname === "/api/shortlists" && method === "POST") {
      const created = makeShortlist(`created-${nextId++}`, String(body.name), {
        startDate: String(body.startDate),
        endDate: String(body.endDate),
        location: (body.location as string | null) ?? null,
        note: (body.note as string | null) ?? null,
        games: (settings.gamesFor ? settings.gamesFor({}) : allGames).map((game) =>
          makeShortlistGame(game),
        ),
      });
      shortlists.push(created);
      return Response.json(
        { ...listItemOf(created), shareToken: created.shareToken },
        { status: 201 },
      );
    }
    const match = pathname.match(
      /^\/api\/shortlists\/([^/]+)(?:\/(open|games\/remove-without-thumbs-up|games|update))?(?:\/(\d+))?$/,
    );
    const shortlist = shortlists.find((entry) => entry.id === match?.[1]);
    if (!match || !shortlist) return Response.json({ error: "not_found" }, { status: 404 });
    const [, , part, gameId] = match;

    if (!part && method === "GET") {
      const sort = url.searchParams.get("sort") ?? "votes";
      const direction = url.searchParams.get("dir") ?? "desc";
      return Response.json({ ...shortlist, games: sortedGames(shortlist, sort, direction) });
    }
    if (!part && method === "PATCH") {
      Object.assign(shortlist, body);
      return new Response(null, { status: 204 });
    }
    if (!part && method === "DELETE") {
      shortlists.splice(shortlists.indexOf(shortlist), 1);
      return new Response(null, { status: 204 });
    }
    if (part === "open") {
      shortlist.phase = "open";
      return new Response(null, { status: 204 });
    }
    if (part === "games/remove-without-thumbs-up") {
      const before = shortlist.games.length;
      shortlist.games = shortlist.games.filter((game) => game.upCount > 0);
      return Response.json({ removed: before - shortlist.games.length });
    }
    if (part === "games" && method === "POST") {
      const game = allGames.find((entry) => entry.bggId === body.bggId);
      if (!game) return Response.json({ error: "game_not_found" }, { status: 404 });
      shortlist.games.push(makeShortlistGame(game, { addedBy: "organizer" }));
      return Response.json({ bggId: game.bggId }, { status: 201 });
    }
    if (part === "games" && method === "DELETE") {
      shortlist.games = shortlist.games.filter((game) => game.bggId !== Number(gameId));
      return new Response(null, { status: 204 });
    }
    if (part === "update" && method === "GET") {
      return Response.json(updates[shortlist.id] ?? { updateAvailable: false });
    }
    if (part === "update" && method === "POST") {
      const check = updates[shortlist.id];
      if (check?.updateAvailable) {
        const removed = new Set(check.removes.map((game) => game.bggId));
        shortlist.games = shortlist.games.filter((game) => !removed.has(game.bggId));
        for (const add of check.adds) {
          const game = allGames.find((entry) => entry.bggId === add.bggId);
          if (game) shortlist.games.push(makeShortlistGame(game));
        }
      }
      updates[shortlist.id] = { updateAvailable: false };
      return Response.json({
        added: check?.updateAvailable ? check.adds.length : 0,
        removed: check?.updateAvailable ? check.removes.length : 0,
      });
    }
    return null;
  }

  function respond(url: URL, request: RecordedRequest): Response {
    const { pathname } = url;
    const method = request.method;
    const body = (request.json ?? {}) as Record<string, unknown> & {
      filter?: FilterDefinition;
      search?: string;
    };

    const failure = failures.findIndex(
      (entry) => entry.method === method && entry.path.test(pathname),
    );
    if (failure >= 0) {
      const [entry] = failures.splice(failure, 1);
      return Response.json(entry?.body, { status: entry?.status });
    }

    const shareResponse = respondToShare(pathname, method, request);
    if (shareResponse) return shareResponse;
    if (pathname.startsWith("/api/share/")) {
      return Response.json({ error: "Shortlist not found." }, { status: 404 });
    }

    if (pathname === "/api/me")
      return Response.json({ id: "1", email: settings.email ?? "organizer@example.test" });
    if (pathname === "/api/sync-status") {
      return Response.json(settings.syncStatus ?? { lastSuccessfulSyncAt: null, jobs: [] });
    }
    if (pathname === "/api/games/count") {
      const count = settings.countFor ? settings.countFor(body) : allGames.length;
      return Response.json({ count });
    }
    if (pathname === "/api/games/search") {
      const matching = settings.gamesFor ? settings.gamesFor(body) : allGames;
      const offset = Number(body.offset ?? 0);
      const limit = Number(body.limit ?? 50);
      return Response.json({
        total: matching.length,
        games: matching.slice(offset, offset + limit),
      });
    }
    if (pathname === "/api/games/random") {
      const matching = settings.gamesFor ? settings.gamesFor(body) : allGames;
      const game = settings.randomFor
        ? settings.randomFor(matching)
        : (matching[randomPickCount++ % Math.max(matching.length, 1)] ?? null);
      return Response.json({ game });
    }
    const detailsMatch = pathname.match(/^\/api\/games\/(\d+)$/);
    if (detailsMatch) return Response.json(detailsOf(Number(detailsMatch[1])));
    if (pathname === "/api/filter-options" && method === "GET") return Response.json(options);
    if (pathname === "/api/filter-options/available") {
      const values = settings.availableValues
        ? settings.availableValues({ option: String(body.option), filter: body.filter })
        : [];
      return Response.json({ values });
    }
    if (pathname === "/api/settings/chips") {
      if (method === "PUT") chips = (body.criteria as string[]) ?? [];
      return Response.json({ criteria: chips });
    }
    if (pathname === "/api/filters" && method === "GET") {
      return Response.json({
        filters: [...savedFilters]
          .sort(
            (a, b) =>
              Number(b.isFavourite ?? false) - Number(a.isFavourite ?? false) ||
              a.name.localeCompare(b.name),
          )
          .map(summaryOf),
      });
    }
    if (pathname === "/api/filters" && method === "POST") {
      const name = String(body.name ?? "").trim();
      if (isNameTaken(name)) return Response.json({ error: "name_taken" }, { status: 409 });
      const created: FakeSavedFilter = {
        id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`,
        name,
        definition: body.definition as FilterDefinition,
      };
      savedFilters.push(created);
      return Response.json(fullOf(created), { status: 201 });
    }

    const shortlistResponse = respondToShortlists(pathname, method, url, body);
    if (shortlistResponse) return shortlistResponse;

    const match = pathname.match(/^\/api\/filters\/([^/]+)(\/usages|\/duplicate|\/favourite)?$/);
    if (match) {
      const filter = savedFilters.find((entry) => entry.id === match[1]);
      if (!filter) return Response.json({ error: "not_found" }, { status: 404 });
      if (match[2] === "/usages") {
        return Response.json(settings.usages?.[filter.id] ?? { filters: [], shortlists: [] });
      }
      if (match[2] === "/favourite" && method === "PUT") {
        filter.isFavourite = body.favourite === true;
        return Response.json(fullOf(filter));
      }
      if (match[2] === "/duplicate") {
        const copy: FakeSavedFilter = {
          id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`,
          name: `${filter.name} (copy)`,
          definition: filter.definition,
        };
        savedFilters.push(copy);
        return Response.json(fullOf(copy), { status: 201 });
      }
      if (method === "GET") return Response.json(fullOf(filter));
      if (method === "PATCH") {
        if (typeof body.name === "string") {
          if (isNameTaken(body.name, filter.id))
            return Response.json({ error: "name_taken" }, { status: 409 });
          filter.name = body.name.trim();
        }
        if (body.definition) filter.definition = body.definition as FilterDefinition;
        return Response.json(fullOf(filter));
      }
      if (method === "DELETE") {
        savedFilters.splice(savedFilters.indexOf(filter), 1);
        return new Response(null, { status: 204 });
      }
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  }

  const requests = stubApi(respond);

  return {
    requests,
    savedFilters,
    shortlists,
    /** Changes a shortlist for the next requests, like the organizer or another person did. */
    changeShare(shareToken: string, changes: Partial<OpenShareView>) {
      const view = shares.get(shareToken);
      if (view) Object.assign(view, changes);
    },
    /** The next request with this method and path gets this answer instead. */
    failNext(method: string, path: RegExp, status: number, body: unknown) {
      failures.push({ method, path, status, body });
    },
    requestsTo(method: string, pathname: string) {
      return requests.filter(
        (request) => request.method === method && request.url.pathname === pathname,
      );
    },
    get chips() {
      return chips;
    },
  };
}

import type { FilterDefinition } from "@bg-shortlist/server/filters/definition";
import type { FilterOptions, FilterUsages, GameSummary } from "@/lib/queries";
import { type RecordedRequest, stubApi } from "./render-app";

export type FakeSavedFilter = {
  id: string;
  name: string;
  definition: FilterDefinition;
};

const NOW = "2026-01-01T00:00:00.000Z";

export const EMPTY_OPTIONS: FilterOptions = {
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

export type FakeServerOptions = {
  email?: string;
  games?: GameSummary[];
  /** The answer to a count. The default is the number of games. */
  countFor?: (body: { filter?: FilterDefinition; search?: string }) => number;
  /** The games that a search returns. The default is every game. */
  gamesFor?: (body: { filter?: FilterDefinition; search?: string }) => GameSummary[];
  options?: Partial<FilterOptions>;
  availableValues?: (body: {
    option: string;
    filter?: FilterDefinition;
  }) => { value: string | number; gameCount: number }[];
  savedFilters?: FakeSavedFilter[];
  usages?: Record<string, FilterUsages>;
  chips?: string[];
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

  const options: FilterOptions = { ...EMPTY_OPTIONS, ...settings.options };
  const allGames = settings.games ?? [];

  const summaryOf = (filter: FakeSavedFilter) => ({
    id: filter.id,
    name: filter.name,
    createdAt: NOW,
    updatedAt: NOW,
    definitionUpdatedAt: NOW,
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

    if (pathname === "/api/me")
      return Response.json({ id: "1", email: settings.email ?? "organizer@example.test" });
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
        filters: [...savedFilters].sort((a, b) => a.name.localeCompare(b.name)).map(summaryOf),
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

    const match = pathname.match(/^\/api\/filters\/([^/]+)(\/usages|\/duplicate)?$/);
    if (match) {
      const filter = savedFilters.find((entry) => entry.id === match[1]);
      if (!filter) return Response.json({ error: "not_found" }, { status: 404 });
      if (match[2] === "/usages") {
        return Response.json(settings.usages?.[filter.id] ?? { filters: [], shortlists: [] });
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

import type { FilterDefinition } from "@bg-shortlist/server/filters/definition";
import type { Sort } from "@bg-shortlist/server/games/sorts";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import type { InferResponseType } from "hono/client";
import { countLeaves } from "@/filters/tree";
import type { ApiClient } from "./api";
import { readSuccess } from "./api-error";

export const GAMES_PAGE_SIZE = 50;

export function useApi(): ApiClient {
  return useRouteContext({ from: "__root__" }).api;
}

type Client = ApiClient["api"];
export type FilterOptions = InferResponseType<Client["filter-options"]["$get"], 200>;
export type AvailableOption = Parameters<
  Client["filter-options"]["available"]["$post"]
>[0]["json"]["option"];
export type AvailableValues = InferResponseType<
  Client["filter-options"]["available"]["$post"],
  200
>["values"];
export type SavedFilterSummary = InferResponseType<
  Client["filters"]["$get"],
  200
>["filters"][number];
export type SavedFilter = InferResponseType<Client["filters"][":id"]["$get"], 200>;
export type FilterUsages = InferResponseType<Client["filters"][":id"]["usages"]["$get"], 200>;
export type SyncStatus = InferResponseType<Client["sync-status"]["$get"], 200>;
export type GameSummary = InferResponseType<
  Client["games"]["search"]["$post"],
  200
>["games"][number];
export type GameDetails = InferResponseType<Client["games"][":bggId"]["$get"], 200>;

/** A filter with no criteria and no saved filters has no effect, so the request leaves it out. */
export function filterForRequest(filter: FilterDefinition | undefined) {
  return filter && countLeaves(filter.root) > 0 ? filter : undefined;
}

export type GameQuery = {
  filter: FilterDefinition | undefined;
  search: string | undefined;
};

export function useFilterOptions() {
  const api = useApi();
  return useQuery({
    queryKey: ["filter-options"],
    staleTime: 5 * 60_000,
    queryFn: async () => readSuccess<FilterOptions>(await api.api["filter-options"].$get()),
  });
}

export function useSavedFilters() {
  const api = useApi();
  return useQuery({
    queryKey: ["saved-filters"],
    queryFn: async () =>
      (await readSuccess<{ filters: SavedFilterSummary[] }>(await api.api.filters.$get())).filters,
  });
}

const byFavouriteThenName = (a: SavedFilterSummary, b: SavedFilterSummary) =>
  Number(b.isFavourite) - Number(a.isFavourite) || a.name.localeCompare(b.name);

/** Shows the star at once. The list goes back to the old state when the server refuses. */
export function useSetFavourite() {
  const api = useApi();
  const queryClient = useQueryClient();
  const listKey = ["saved-filters"];
  return useMutation({
    mutationFn: async ({ id, favourite }: { id: string; favourite: boolean }) =>
      readSuccess<SavedFilter>(
        await api.api.filters[":id"].favourite.$put({ param: { id }, json: { favourite } }),
      ),
    onMutate: async ({ id, favourite }) => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const before = queryClient.getQueryData<SavedFilterSummary[]>(listKey);
      queryClient.setQueryData<SavedFilterSummary[]>(listKey, (filters) =>
        filters
          ?.map((filter) => (filter.id === id ? { ...filter, isFavourite: favourite } : filter))
          .sort(byFavouriteThenName),
      );
      return { before };
    },
    onError: (_error, _input, context) => queryClient.setQueryData(listKey, context?.before),
    onSettled: async (_data, _error, { id }) => {
      await queryClient.invalidateQueries({ queryKey: listKey });
      await queryClient.invalidateQueries({ queryKey: ["saved-filter", id] });
    },
  });
}

export function useSavedFilter(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: ["saved-filter", id],
    enabled: id !== undefined,
    queryFn: async () =>
      readSuccess<SavedFilter>(await api.api.filters[":id"].$get({ param: { id: id as string } })),
  });
}

export function useFilterUsages(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: ["saved-filter-usages", id],
    enabled: id !== undefined,
    gcTime: 0,
    queryFn: async () =>
      readSuccess<FilterUsages>(
        await api.api.filters[":id"].usages.$get({ param: { id: id as string } }),
      ),
  });
}

export function useChipSettings() {
  const api = useApi();
  return useQuery({
    queryKey: ["chip-settings"],
    queryFn: async () =>
      (await readSuccess<{ criteria: string[] }>(await api.api.settings.chips.$get())).criteria,
  });
}

export function useSaveChipSettings() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      criteria: Parameters<Client["settings"]["chips"]["$put"]>[0]["json"]["criteria"],
    ) => readSuccess(await api.api.settings.chips.$put({ json: { criteria } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["chip-settings"] }),
  });
}

export function useGameCount({ filter, search }: GameQuery) {
  const api = useApi();
  return useQuery({
    queryKey: ["game-count", filterForRequest(filter) ?? null, search ?? null],
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await readSuccess<{ count: number }>(
          await api.api.games.count.$post({ json: { filter: filterForRequest(filter), search } }),
        )
      ).count,
  });
}

export function useGameSearch(input: GameQuery & { sort: Sort; direction: "asc" | "desc" }) {
  const api = useApi();
  const { filter, search, sort, direction } = input;
  return useInfiniteQuery({
    queryKey: ["games", filterForRequest(filter) ?? null, search ?? null, sort, direction],
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) =>
      readSuccess<{ total: number; games: GameSummary[] }>(
        await api.api.games.search.$post({
          json: {
            filter: filterForRequest(filter),
            search,
            sort,
            direction,
            limit: GAMES_PAGE_SIZE,
            offset: pageParam,
          },
        }),
      ),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((total, page) => total + page.games.length, 0);
      return loaded < lastPage.total && lastPage.games.length > 0 ? loaded : undefined;
    },
  });
}

export function useAvailableValues(
  input: GameQuery & { option: AvailableOption; enabled: boolean },
) {
  const api = useApi();
  const { filter, search, option, enabled } = input;
  return useQuery({
    queryKey: ["available-values", option, filterForRequest(filter) ?? null, search ?? null],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await readSuccess<{ values: AvailableValues }>(
          await api.api["filter-options"].available.$post({
            json: { option, filter: filterForRequest(filter), search },
          }),
        )
      ).values,
  });
}

/**
 * Picks one game from all results of the query. It runs when the hook mounts and again on
 * `refetch`. Nothing is cached, so every pick is new.
 */
export function useRandomGame({ filter, search }: GameQuery) {
  const api = useApi();
  return useQuery({
    queryKey: ["random-game", filterForRequest(filter) ?? null, search ?? null],
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () =>
      (
        await readSuccess<{ game: GameSummary | null }>(
          await api.api.games.random.$post({ json: { filter: filterForRequest(filter), search } }),
        )
      ).game,
  });
}

export function useGameDetails(bggId: number) {
  const api = useApi();
  return useQuery({
    queryKey: ["game-details", bggId],
    staleTime: 5 * 60_000,
    queryFn: async () =>
      readSuccess<GameDetails>(
        await api.api.games[":bggId"].$get({ param: { bggId: String(bggId) } }),
      ),
  });
}

export function useSyncStatus() {
  const api = useApi();
  return useQuery({
    queryKey: ["sync-status"],
    staleTime: 60_000,
    queryFn: async () => readSuccess<SyncStatus>(await api.api["sync-status"].$get()),
  });
}

import type { Sort } from "@bg-shortlist/server/games/sorts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { readNoContent, readSuccess } from "./api-error";
import { type GameSummary, useApi } from "./queries";

type Shortlists = ReturnType<typeof useApi>["api"]["shortlists"];
type ShortlistClient = Shortlists[":id"];

export type ShortlistListItem = InferResponseType<Shortlists["$get"], 200>["shortlists"][number];
export type ShortlistDetail = InferResponseType<ShortlistClient["$get"], 200>;
export type ShortlistGame = ShortlistDetail["games"][number];
export type ShortlistParticipant = ShortlistDetail["participants"][number];
export type ShortlistPhase = ShortlistDetail["phase"];
export type CreatedShortlist = InferResponseType<Shortlists["$post"], 201>;
export type CreateShortlistInput = InferRequestType<Shortlists["$post"]>["json"];
export type ShortlistChanges = InferRequestType<Shortlists[":id"]["$patch"]>["json"];
export type UpdateCheck = InferResponseType<Shortlists[":id"]["update"]["$get"], 200>;
export type ShortlistSort = Sort | "votes";
export type SortDirection = "asc" | "desc";

export const SHORTLIST_LIMIT = 500;

export function useShortlists() {
  const api = useApi();
  return useQuery({
    queryKey: ["shortlists"],
    queryFn: async () =>
      (await readSuccess<{ shortlists: ShortlistListItem[] }>(await api.api.shortlists.$get()))
        .shortlists,
  });
}

export function useShortlist(id: string, sort: ShortlistSort, direction: SortDirection) {
  const api = useApi();
  return useQuery({
    queryKey: ["shortlist", id, sort, direction],
    queryFn: async () =>
      readSuccess<ShortlistDetail>(
        await api.api.shortlists[":id"].$get({
          param: { id },
          query: { sort, dir: direction },
        }),
      ),
  });
}

export function useUpdateCheck(id: string, isEnabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: ["shortlist-update", id],
    enabled: isEnabled,
    queryFn: async () =>
      readSuccess<UpdateCheck>(await api.api.shortlists[":id"].update.$get({ param: { id } })),
  });
}

/** Searches games by name for the add-game dialog. No filter applies. */
export function useGameNameSearch(search: string) {
  const api = useApi();
  return useQuery({
    queryKey: ["game-name-search", search],
    enabled: search !== "",
    queryFn: async () =>
      readSuccess<{ total: number; games: GameSummary[] }>(
        await api.api.games.search.$post({ json: { search, limit: 20 } }),
      ),
  });
}

export function useShortlistMutations(id?: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const refresh = async () => {
    if (id) {
      await queryClient.invalidateQueries({ queryKey: ["shortlist", id] });
      await queryClient.invalidateQueries({ queryKey: ["shortlist-update", id] });
    }
    await queryClient.invalidateQueries({ queryKey: ["shortlists"] });
  };

  return {
    create: useMutation({
      mutationFn: async (input: CreateShortlistInput) =>
        readSuccess<CreatedShortlist>(await api.api.shortlists.$post({ json: input })),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ["shortlists"] }),
    }),
    change: useMutation({
      mutationFn: async (changes: ShortlistChanges) =>
        readNoContent(
          await api.api.shortlists[":id"].$patch({ param: { id: id as string }, json: changes }),
        ),
      onSuccess: refresh,
    }),
    open: useMutation({
      mutationFn: async () =>
        readNoContent(await api.api.shortlists[":id"].open.$post({ param: { id: id as string } })),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: async () =>
        readNoContent(await api.api.shortlists[":id"].$delete({ param: { id: id as string } })),
      onSuccess: async () => {
        queryClient.removeQueries({ queryKey: ["shortlist", id] });
        queryClient.removeQueries({ queryKey: ["shortlist-update", id] });
        // A saved filter may be free again.
        await queryClient.invalidateQueries({ queryKey: ["saved-filter-usages"] });
        await queryClient.invalidateQueries({ queryKey: ["shortlists"] });
      },
    }),
    addGame: useMutation({
      mutationFn: async (bggId: number) =>
        readSuccess(
          await api.api.shortlists[":id"].games.$post({
            param: { id: id as string },
            json: { bggId },
          }),
        ),
      onSuccess: refresh,
    }),
    removeGame: useMutation({
      mutationFn: async (bggId: number) =>
        readNoContent(
          await api.api.shortlists[":id"].games[":bggId"].$delete({
            param: { id: id as string, bggId: String(bggId) },
          }),
        ),
      onSuccess: refresh,
    }),
    removeGamesWithoutThumbsUp: useMutation({
      mutationFn: async () =>
        readSuccess<{ removed: number }>(
          await api.api.shortlists[":id"].games["remove-without-thumbs-up"].$post({
            param: { id: id as string },
          }),
        ),
      onSuccess: refresh,
    }),
    applyUpdate: useMutation({
      mutationFn: async () =>
        readSuccess<{ added: number; removed: number }>(
          await api.api.shortlists[":id"].update.$post({ param: { id: id as string } }),
        ),
      onSuccess: refresh,
    }),
  };
}

import type { ParticipantColor } from "@bg-shortlist/server/db/palette";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { saveLocalParticipant } from "@/participant/local-participant";
import { readSuccess } from "./api-error";
import { type GameDetails, useApi } from "./queries";

type Share = ReturnType<typeof useApi>["api"]["share"][":shareToken"];

export type ShareView = InferResponseType<Share["$get"], 200>;
export type OpenShareView = Extract<ShareView, { status: "open" | "past" }>;
export type ShareGame = OpenShareView["games"][number];
export type ShareParticipant = OpenShareView["participants"][number];

export const REFRESH_INTERVAL_MS = 30_000;

const shareKey = (shareToken: string) => ["share", shareToken] as const;
const deviceHeader = (deviceToken: string) => ({ "x-device-token": deviceToken });

/**
 * The shortlist as one browser sees it. The calls send no organizer token: the API client only
 * adds one when somebody is signed in, and the server ignores it on these routes.
 */
export function useShareView(shareToken: string, deviceToken: string) {
  const api = useApi();
  return useQuery({
    queryKey: shareKey(shareToken),
    refetchInterval: (query) => (query.state.data?.status === "open" ? REFRESH_INTERVAL_MS : false),
    refetchOnWindowFocus: true,
    queryFn: async () =>
      readSuccess<ShareView>(
        await api.api.share[":shareToken"].$get({
          param: { shareToken },
          header: deviceHeader(deviceToken),
        }),
      ),
  });
}

/** The details of one game. The share link is enough, so it works before the person joins. */
export function useSharedGameDetails(shareToken: string, bggId: number) {
  const api = useApi();
  return useQuery({
    queryKey: ["share-game-details", shareToken, bggId],
    staleTime: 5 * 60_000,
    queryFn: async () =>
      readSuccess<GameDetails>(
        await api.api.share[":shareToken"].games[":bggId"].$get({
          param: { shareToken, bggId: String(bggId) },
        }),
      ),
  });
}

function withParticipant(view: ShareView, me: ShareParticipant): ShareView {
  if (view.status === "draft") return view;
  const others = view.participants.filter((participant) => participant.id !== me.id);
  return { ...view, me, participants: [...others, me] };
}

export function useJoinShortlist(shareToken: string, deviceToken: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; preferredColor: ParticipantColor | null }) =>
      readSuccess<ShareParticipant>(
        await api.api.share[":shareToken"].participant.$post({
          param: { shareToken },
          header: deviceHeader(deviceToken),
          json: {
            name: input.name,
            ...(input.preferredColor ? { preferredColor: input.preferredColor } : {}),
          },
        }),
      ),
    onSuccess: async (me) => {
      saveLocalParticipant({ name: me.name, color: me.color });
      queryClient.setQueryData<ShareView>(shareKey(shareToken), (view) =>
        view ? withParticipant(view, me) : view,
      );
      await queryClient.invalidateQueries({ queryKey: shareKey(shareToken) });
    },
  });
}

export function useRenameParticipant(shareToken: string, deviceToken: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) =>
      readSuccess<ShareParticipant>(
        await api.api.share[":shareToken"].participant.$patch({
          param: { shareToken },
          header: deviceHeader(deviceToken),
          json: { name },
        }),
      ),
    onSuccess: async (me) => {
      saveLocalParticipant({ name: me.name, color: me.color });
      queryClient.setQueryData<ShareView>(shareKey(shareToken), (view) =>
        view ? withParticipant(view, me) : view,
      );
      await queryClient.invalidateQueries({ queryKey: shareKey(shareToken) });
    },
  });
}

export type MyVote = 1 | -1 | null;

function withMyVote(view: ShareView, bggId: number, vote: MyVote): ShareView {
  if (view.status === "draft" || !view.me) return view;
  const me = view.me;
  return {
    ...view,
    games: view.games.map((game) => {
      if (game.bgg_id !== bggId) return game;
      const hadUp = game.my_vote === 1;
      const hadDown = game.my_vote === -1;
      const otherVoters = game.up_voters.filter((voter) => voter.id !== me.id);
      return {
        ...game,
        my_vote: vote,
        up_count: game.up_count - (hadUp ? 1 : 0) + (vote === 1 ? 1 : 0),
        down_count: game.down_count - (hadDown ? 1 : 0) + (vote === -1 ? 1 : 0),
        up_voters: vote === 1 ? [...otherVoters, me] : otherVoters,
      };
    }),
  };
}

/** Gives, changes or clears a vote. The page shows the change at once and undoes it when the call fails. */
export function useSetVote(shareToken: string, deviceToken: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const change = (bggId: number, vote: MyVote) =>
    queryClient.setQueryData<ShareView>(shareKey(shareToken), (view) =>
      view ? withMyVote(view, bggId, vote) : view,
    );
  return useMutation({
    mutationFn: async (input: { bggId: number; vote: MyVote; previousVote: MyVote }) =>
      readSuccess(
        await api.api.share[":shareToken"].games[":bggId"].vote.$put({
          param: { shareToken, bggId: String(input.bggId) },
          header: deviceHeader(deviceToken),
          json: { vote: input.vote },
        }),
      ),
    onMutate: async ({ bggId, vote }) => {
      // A refetch that is on its way would bring back the old votes.
      await queryClient.cancelQueries({ queryKey: shareKey(shareToken) });
      change(bggId, vote);
    },
    // Undo only this change, so a second vote that is still in flight stays.
    onError: (_error, { bggId, previousVote }) => change(bggId, previousVote),
    onSettled: () => queryClient.invalidateQueries({ queryKey: shareKey(shareToken) }),
  });
}

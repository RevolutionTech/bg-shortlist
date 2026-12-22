import type { ParticipantColor } from "@bg-shortlist/server/db/palette";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { saveLocalParticipant } from "@/participant/local-participant";
import { readSuccess } from "./api-error";
import { useApi } from "./queries";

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

function withMyInterest(view: ShareView, bggId: number, interested: boolean): ShareView {
  if (view.status === "draft" || !view.me) return view;
  const myId = view.me.id;
  const others = view.interests.filter(
    (interest) => !(interest.participant_id === myId && interest.bgg_id === bggId),
  );
  return {
    ...view,
    interests: interested ? [...others, { participant_id: myId, bgg_id: bggId }] : others,
  };
}

/** Marks or unmarks a game. The page shows the change at once and undoes it when the call fails. */
export function useSetInterest(shareToken: string, deviceToken: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const change = (bggId: number, interested: boolean) =>
    queryClient.setQueryData<ShareView>(shareKey(shareToken), (view) =>
      view ? withMyInterest(view, bggId, interested) : view,
    );
  return useMutation({
    mutationFn: async (input: { bggId: number; interested: boolean }) =>
      readSuccess(
        await api.api.share[":shareToken"].interests[":bggId"].$put({
          param: { shareToken, bggId: String(input.bggId) },
          header: deviceHeader(deviceToken),
          json: { interested: input.interested },
        }),
      ),
    onMutate: async ({ bggId, interested }) => {
      // A refetch that is on its way would bring back the old marks.
      await queryClient.cancelQueries({ queryKey: shareKey(shareToken) });
      change(bggId, interested);
    },
    // Undo only this change, so a second mark that is still in flight stays.
    onError: (_error, { bggId, interested }) => change(bggId, !interested),
    onSettled: () => queryClient.invalidateQueries({ queryKey: shareKey(shareToken) }),
  });
}

import { useEffect, useMemo, useRef, useState } from "react";
import { SortControl } from "@/components/shortlists/sort-control";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api-error";
import {
  type MyVote,
  type OpenShareView,
  type ShareGame,
  useJoinShortlist,
  useRenameParticipant,
  useSetVote,
  useShareView,
} from "@/lib/participant-queries";
import { readLocalParticipant } from "@/participant/local-participant";
import {
  defaultDirectionOf,
  type ShareDirection,
  type ShareSearchParams,
  type ShareSort,
} from "@/participant/share-search-params";
import { sortGames } from "@/participant/sort-games";
import { useSteadyOrder } from "@/participant/steady-order";
import { dateRangeText } from "@/shortlists/shortlist-display";
import { ParticipantGameList } from "./participant-game-list";
import { ParticipantIdentity } from "./participant-identity";

function PageFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-3 pb-10">
      <header className="sticky top-0 z-10 -mx-3 border-b bg-background px-3 py-2">
        <p className="flex items-center gap-2 text-base font-semibold md:text-lg">
          <img
            src="/logo.png"
            alt=""
            className="size-7 shrink-0 dark:rounded-md dark:bg-white dark:p-0.5"
          />
          BG Shortlist
        </p>
      </header>
      {children}
    </div>
  );
}

function describeJoinError(error: unknown) {
  if (error instanceof ApiError && error.status === 404) {
    return "This shortlist is not open for joining.";
  }
  return "Could not join. Check your connection and try again.";
}

export function SharedShortlistPage({
  shareToken,
  search,
  onSearchChange,
}: {
  shareToken: string;
  search: ShareSearchParams;
  onSearchChange: (search: ShareSearchParams) => void;
}) {
  // The device token is made once for this browser, so read it once for the page.
  const [stored] = useState(readLocalParticipant);
  const view = useShareView(shareToken, stored.deviceToken);
  const join = useJoinShortlist(shareToken, stored.deviceToken);
  const rename = useRenameParticipant(shareToken, stored.deviceToken);
  const setVote = useSetVote(shareToken, stored.deviceToken);
  const [voteErrorMessage, setVoteErrorMessage] = useState<string | null>(null);
  const hasTriedSavedName = useRef(false);

  const data = view.data;
  const needsToJoin = data?.status === "open" && data.me === null;
  useEffect(() => {
    if (!needsToJoin || hasTriedSavedName.current) return;
    const latest = readLocalParticipant();
    if (latest.name === null) return;
    hasTriedSavedName.current = true;
    join.mutate({ name: latest.name, preferredColor: latest.color });
  }, [needsToJoin, join.mutate]);

  if (view.isPending) {
    return (
      <PageFrame>
        <p className="py-6 text-center text-muted-foreground">Loading shortlist…</p>
      </PageFrame>
    );
  }
  if (view.isError || !data) {
    const isMissing = view.error instanceof ApiError && view.error.status === 404;
    return (
      <PageFrame>
        <div role="alert" className="flex flex-col items-center gap-2 py-6 text-center">
          <h1 className="text-xl font-semibold">
            {isMissing ? "Shortlist not found" : "Could not load the shortlist"}
          </h1>
          {isMissing ? (
            <p className="text-muted-foreground">Check the link that you were given.</p>
          ) : (
            <Button variant="outline" onClick={() => view.refetch()}>
              Retry
            </Button>
          )}
        </div>
      </PageFrame>
    );
  }
  if (data.status === "draft") {
    return (
      <PageFrame>
        <h1 className="text-xl font-semibold break-words">{data.name}</h1>
        <p className="rounded-lg bg-muted p-2 text-sm">Not open yet</p>
      </PageFrame>
    );
  }

  return (
    <PageFrame>
      <OpenOrPastShortlist
        shareToken={shareToken}
        view={data}
        search={search}
        onSearchChange={onSearchChange}
        identity={
          data.status === "open" ? (
            <ParticipantIdentity
              me={data.me}
              savedName={readLocalParticipant().name}
              isJoining={join.isPending}
              joinErrorMessage={join.isError ? describeJoinError(join.error) : null}
              isRenaming={rename.isPending}
              renameErrorMessage={rename.isError ? "Could not change your name. Try again." : null}
              onJoin={(name) => join.mutate({ name, preferredColor: readLocalParticipant().color })}
              onRename={(name, onDone) => rename.mutate(name, { onSuccess: onDone })}
            />
          ) : null
        }
        voteErrorMessage={voteErrorMessage}
        onVote={(game, vote) => {
          setVoteErrorMessage(null);
          setVote.mutate(
            { bggId: game.bgg_id, vote, previousVote: game.my_vote },
            {
              onError: () =>
                setVoteErrorMessage(`Could not save your vote for ${game.name}. Try again.`),
            },
          );
        }}
      />
    </PageFrame>
  );
}

function OpenOrPastShortlist({
  shareToken,
  view,
  search,
  onSearchChange,
  identity,
  voteErrorMessage,
  onVote,
}: {
  shareToken: string;
  view: OpenShareView;
  search: ShareSearchParams;
  onSearchChange: (search: ShareSearchParams) => void;
  identity: React.ReactNode;
  voteErrorMessage: string | null;
  onVote: (game: ShareGame, vote: MyVote) => void;
}) {
  const sort: ShareSort = search.sort ?? "votes";
  const direction: ShareDirection = search.dir ?? defaultDirectionOf(sort);
  const isPast = view.status === "past";

  const liveGames = useMemo(
    () =>
      sortGames(
        view.games,
        (game) => ({ up: game.up_count, down: game.down_count }),
        sort,
        direction,
      ),
    [view.games, sort, direction],
  );
  const steadyIds = useSteadyOrder(
    liveGames.map((game) => game.bgg_id),
    `${sort}:${direction}`,
  );
  const games = useMemo(() => {
    const byId = new Map(liveGames.map((game) => [game.bgg_id, game]));
    return steadyIds.flatMap((id) => byId.get(id) ?? []);
  }, [liveGames, steadyIds]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold break-words">{view.name}</h1>
        <p className="text-sm text-muted-foreground">
          {dateRangeText(view.start_date, view.end_date)}
          {view.location && ` · ${view.location}`}
        </p>
        {view.note && <p className="text-sm break-words whitespace-pre-line">{view.note}</p>}
      </div>

      {isPast && (
        <p className="rounded-lg bg-muted p-2 text-sm">
          This event is over. You can see the results, but you cannot change your votes.
        </p>
      )}
      {identity}

      <SortControl
        sort={sort}
        direction={direction}
        onSortChange={(next) => onSearchChange({ sort: next === "votes" ? undefined : next })}
        onDirectionChange={(next) =>
          onSearchChange({
            sort: search.sort,
            dir: next === defaultDirectionOf(sort) ? undefined : next,
          })
        }
      />

      {voteErrorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {voteErrorMessage}
        </p>
      )}
      {view.games.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">No games in this shortlist.</p>
      ) : (
        <ParticipantGameList
          shareToken={shareToken}
          games={games}
          sort={sort}
          canVote={view.me !== null}
          isReadOnly={isPast}
          onVote={onVote}
        />
      )}
    </>
  );
}

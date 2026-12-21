import { SORTS } from "@bg-shortlist/server/games/sorts";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  EllipsisIcon,
  PencilIcon,
  PlusIcon,
  ShareIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SORT_LABELS } from "@/games/game-display";
import { ApiError } from "@/lib/api-error";
import {
  type ShortlistSort,
  type SortDirection,
  useShortlist,
  useShortlistMutations,
  useUpdateCheck,
} from "@/lib/shortlist-queries";
import { useIsWide } from "@/lib/use-media-query";
import {
  dateRangeText,
  describeShortlistError,
  gamesText,
  PHASE_LABELS,
} from "@/shortlists/shortlist-display";
import { AddGameDialog } from "./add-game-dialog";
import { ConfirmDialog } from "./confirm-dialog";
import { EditShortlistDialog } from "./edit-shortlist-dialog";
import { ResponsesPanel } from "./responses-panel";
import { ShareDialog } from "./share-dialog";
import { ShortlistGameList } from "./shortlist-game-list";
import { UpdateDialog } from "./update-dialog";

type Dialog = "edit" | "share" | "open" | "delete" | "add" | "update" | null;

const SORT_CHOICES: ShortlistSort[] = ["votes", ...SORTS];
const sortLabel = (sort: ShortlistSort) => (sort === "votes" ? "Votes" : SORT_LABELS[sort]);

export function ShortlistPage({ id }: { id: string }) {
  const navigate = useNavigate();
  const isWide = useIsWide();
  const [sort, setSort] = useState<ShortlistSort>("votes");
  const [direction, setDirection] = useState<SortDirection>("desc");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const shortlist = useShortlist(id, sort, direction);
  const detail = shortlist.data;
  const canChange = detail !== undefined && detail.phase !== "past";
  const updateCheck = useUpdateCheck(id, canChange);
  const { open, remove, removeGame } = useShortlistMutations(id);

  if (shortlist.isPending) {
    return <p className="py-6 text-center text-muted-foreground">Loading shortlist…</p>;
  }
  if (shortlist.isError || !detail) {
    const isMissing = shortlist.error instanceof ApiError && shortlist.error.status === 404;
    return (
      <div role="alert" className="flex flex-col items-center gap-2 py-6 text-center">
        <p className="text-destructive">
          {isMissing ? "This shortlist does not exist." : "Could not load the shortlist."}
        </p>
        {isMissing ? (
          <Link to="/shortlists" className="underline">
            Back to the shortlists
          </Link>
        ) : (
          <Button variant="outline" onClick={() => shortlist.refetch()}>
            Retry
          </Button>
        )}
      </div>
    );
  }

  const update = updateCheck.data?.updateAvailable ? updateCheck.data : null;
  const activeGameIds = new Set(detail.games.map((game) => game.bggId));

  async function removeOneGame(bggId: number) {
    setErrorMessage(null);
    try {
      await removeGame.mutateAsync(bggId);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? describeShortlistError(error.code, error.body)
          : "Could not remove the game. Try again.",
      );
    }
  }

  function changeSort(next: ShortlistSort) {
    setSort(next);
    setDirection(next === "votes" ? "desc" : "asc");
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link to="/shortlists" className="text-sm text-muted-foreground underline">
          All shortlists
        </Link>
        <div className="flex items-start gap-2">
          <h2 className="min-w-0 flex-1 text-xl font-semibold break-words">{detail.name}</h2>
          <Badge variant="secondary">{PHASE_LABELS[detail.phase]}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {dateRangeText(detail.startDate, detail.endDate)}
          {detail.location && ` · ${detail.location}`}
        </p>
        {detail.note && <p className="text-sm break-words whitespace-pre-line">{detail.note}</p>}
        {detail.sourceFilter && (
          <p className="text-sm text-muted-foreground">
            Filter:{" "}
            <Link to="/" search={{ saved: detail.sourceFilter.id }} className="underline">
              {detail.sourceFilter.name}
            </Link>
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {detail.phase === "draft" && <Button onClick={() => setDialog("open")}>Open</Button>}
        <Button variant="outline" onClick={() => setDialog("share")}>
          <ShareIcon /> Share
        </Button>
        {isWide && canChange && (
          <Button variant="outline" onClick={() => setDialog("edit")}>
            <PencilIcon /> Edit details
          </Button>
        )}
        {isWide && (
          <Button variant="outline" onClick={() => setDialog("delete")}>
            <Trash2Icon /> Delete
          </Button>
        )}
        {!isWide && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More actions">
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canChange && (
                <DropdownMenuItem onSelect={() => setDialog("edit")}>
                  <PencilIcon /> Edit details
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setDialog("delete")}>
                <Trash2Icon /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {detail.phase === "past" && (
        <p className="rounded-lg bg-muted p-2 text-sm">
          This shortlist is over. You cannot change it.
        </p>
      )}
      {detail.phase === "draft" && (
        <p className="rounded-lg bg-muted p-2 text-sm">
          This is a draft. People see “Not open yet” until you open it.
        </p>
      )}

      {update && (
        <div
          role="status"
          aria-label="Update available"
          className="flex flex-col gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
        >
          <p>
            The filter or the game data changed.{" "}
            {update.adds.length > 0 && `${gamesText(update.adds.length)} to add. `}
            {update.removes.length > 0 && `${gamesText(update.removes.length)} to remove.`}
          </p>
          <Button className="self-start" size="sm" onClick={() => setDialog("update")}>
            Update from filter
          </Button>
        </div>
      )}

      <ResponsesPanel participants={detail.participants} phase={detail.phase} />

      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-semibold">Games ({detail.games.length})</h2>
        {canChange && (
          <Button size="sm" onClick={() => setDialog("add")}>
            <PlusIcon /> Add game
          </Button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <label className="sr-only" htmlFor="shortlist-sort">
          Sort by
        </label>
        <select
          id="shortlist-sort"
          value={sort}
          onChange={(event) => changeSort(event.target.value as ShortlistSort)}
          className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-2 text-base md:flex-none md:text-sm"
        >
          {SORT_CHOICES.map((value) => (
            <option key={value} value={value}>
              {sortLabel(value)}
            </option>
          ))}
        </select>
        <Button
          variant="outline"
          size="icon"
          aria-label={
            direction === "asc"
              ? "Ascending. Switch to descending."
              : "Descending. Switch to ascending."
          }
          onClick={() => setDirection(direction === "asc" ? "desc" : "asc")}
        >
          {direction === "asc" ? <ArrowUpIcon /> : <ArrowDownIcon />}
        </Button>
      </div>

      {errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      )}
      {detail.games.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">
          No games in this shortlist.{canChange && " Add a game."}
        </p>
      ) : (
        <ShortlistGameList
          games={detail.games}
          canChange={canChange}
          onRemove={(game) => removeOneGame(game.bggId)}
        />
      )}

      {dialog === "edit" && (
        <EditShortlistDialog shortlist={detail} onClose={() => setDialog(null)} />
      )}
      {dialog === "share" && (
        <ShareDialog
          shareToken={detail.shareToken}
          phase={detail.phase}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "add" && (
        <AddGameDialog
          shortlistId={id}
          activeGameIds={activeGameIds}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "update" && update && (
        <UpdateDialog shortlistId={id} update={update} onClose={() => setDialog(null)} />
      )}
      {dialog === "open" && (
        <ConfirmDialog
          title="Open this shortlist?"
          description="People can then join with the link and mark the games they want to play. You cannot make it a draft again."
          confirmLabel="Open shortlist"
          onConfirm={() => open.mutateAsync()}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "delete" && (
        <ConfirmDialog
          title="Delete this shortlist?"
          description="The games, the people, and their marks are deleted. This cannot be undone."
          confirmLabel="Delete shortlist"
          isDestructive
          onConfirm={async () => {
            await remove.mutateAsync();
            await navigate({ to: "/shortlists" });
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

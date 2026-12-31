import type { UseQueryResult } from "@tanstack/react-query";
import { ExternalLinkIcon } from "lucide-react";
import { GameThumbnail } from "@/components/game-thumbnail";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  bggLinkFor,
  descriptionText,
  MISSING,
  playerCountsText,
  playersText,
  playingTimeText,
  rankText,
  ratingText,
  weightText,
  yearText,
} from "@/games/game-display";
import { type GameDetails, type GameSummary, useGameDetails } from "@/lib/queries";
import { cn } from "@/lib/utils";

/**
 * The name of a game in a list. A click opens its details. The click area covers the nearest
 * `relative` parent, so the whole row works. Other controls in that parent need `relative z-10`.
 */
export function GameNameButton({
  name,
  onClick,
  className,
}: {
  name: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className={cn(
        "cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:after:ring-3 focus-visible:after:ring-ring/50",
        className,
      )}
    >
      {name}
    </button>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b py-1.5">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{value}</dd>
    </div>
  );
}

/** The list already has the summary, so it shows at once. The details load after it. */
export function GameDetailsDialog({
  game,
  details,
  onClose,
}: {
  game: GameSummary;
  details: UseQueryResult<GameDetails>;
  onClose: () => void;
}) {
  const data = details.data;
  const description = descriptionText(data?.description ?? null);
  const pollText = (rating: "isBest" | "isRecommended") => {
    if (data) return playerCountsText(data.playerCounts.filter((entry) => entry[rating]));
    return details.isError ? MISSING : "…";
  };

  const publisherText = () => {
    if (data) return data.primaryPublisher ?? MISSING;
    return details.isError ? MISSING : "…";
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="flex-row gap-3 pr-8">
          <GameThumbnail imageUrl={game.imageUrl} className="size-24" />
          <div className="flex min-w-0 flex-col gap-1">
            <DialogTitle className="text-lg break-words">{game.name}</DialogTitle>
            <DialogDescription>{yearText(game)}</DialogDescription>
          </div>
        </DialogHeader>

        <dl>
          <Fact label="Players" value={playersText(game)} />
          <Fact label="Best with" value={pollText("isBest")} />
          <Fact label="Recommended with" value={pollText("isRecommended")} />
          <Fact label="Playing time" value={playingTimeText(game)} />
          <Fact label="Weight" value={weightText(game)} />
          <Fact label="BGG rating" value={ratingText(game)} />
          <Fact label="BGG rank" value={rankText(game)} />
          <Fact label="Primary publisher" value={publisherText()} />
        </dl>

        {details.isPending && <p className="text-muted-foreground">Loading details…</p>}
        {details.isError && (
          <div role="alert" className="flex flex-col items-start gap-2">
            <p className="text-destructive">Could not load the details.</p>
            <Button variant="outline" size="sm" onClick={() => details.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {data && data.categories.length > 0 && (
          <section aria-label="Categories">
            <h3 className="font-medium">Categories</h3>
            <p className="text-muted-foreground">{data.categories.join(", ")}</p>
          </section>
        )}
        {data && data.mechanics.length > 0 && (
          <section aria-label="Mechanics">
            <h3 className="font-medium">Mechanics</h3>
            <p className="text-muted-foreground">{data.mechanics.join(", ")}</p>
          </section>
        )}
        {data && (
          <section aria-label="Description">
            <h3 className="font-medium">Description</h3>
            <p className="break-words whitespace-pre-line text-muted-foreground">
              {description ?? "This game has no description."}
            </p>
          </section>
        )}

        <a
          href={bggLinkFor(game.bggId)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 self-start underline"
        >
          View on BoardGameGeek <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
        </a>
      </DialogContent>
    </Dialog>
  );
}

/** The details for the organizer, who can open any game. */
export function OrganizerGameDetailsDialog({
  game,
  onClose,
}: {
  game: GameSummary;
  onClose: () => void;
}) {
  const details = useGameDetails(game.bggId);
  return <GameDetailsDialog game={game} details={details} onClose={onClose} />;
}

import { ImageOffIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MISSING, playersText, playingTimeText, yearText } from "@/games/game-display";
import { type GameQuery, type GameSummary, useRandomGame } from "@/lib/queries";

function GameImage({ game }: { game: GameSummary }) {
  const [hasImageFailed, setHasImageFailed] = useState(false);
  if (game.imageUrl && !hasImageFailed) {
    return (
      <img
        src={game.imageUrl}
        alt={game.name}
        onError={() => setHasImageFailed(true)}
        className="aspect-square w-48 max-w-full rounded-lg bg-muted object-cover"
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={`No image for ${game.name}`}
      className="flex aspect-square w-48 max-w-full items-center justify-center rounded-lg bg-muted text-muted-foreground"
    >
      <ImageOffIcon className="size-8" />
    </div>
  );
}

/** Shows one game picked at random from all results of the query. */
export function RandomGameDialog({ query, onClose }: { query: GameQuery; onClose: () => void }) {
  const pick = useRandomGame(query);
  const game = pick.data;

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Random game</DialogTitle>
          <DialogDescription>One game from all results, picked at random.</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
          {pick.isFetching && <p className="text-muted-foreground">Picking a game…</p>}
          {!pick.isFetching && pick.isError && (
            <p role="alert" className="text-destructive">
              Could not pick a game. Try again.
            </p>
          )}
          {!pick.isFetching && game === null && (
            <p className="text-muted-foreground">No games match. Change the search or filter.</p>
          )}
          {!pick.isFetching && game && (
            <>
              <GameImage game={game} />
              <p className="text-lg font-semibold break-words">{game.name}</p>
              <p className="text-sm text-muted-foreground">
                {[yearText(game), playersText(game), playingTimeText(game)]
                  .filter((part) => part !== MISSING)
                  .join(" · ")}
              </p>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button disabled={pick.isFetching} onClick={() => pick.refetch()}>
            Pick again
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

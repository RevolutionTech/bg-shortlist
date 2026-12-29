import { EllipsisIcon, ThumbsDownIcon, ThumbsUpIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { GameNameButton, OrganizerGameDetailsDialog } from "@/components/game-details-dialog";
import { GameThumbnail } from "@/components/game-thumbnail";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { playersText, playingTimeText } from "@/games/game-display";
import type { ShortlistGame } from "@/lib/shortlist-queries";
import { useIsWide } from "@/lib/use-media-query";
import { ParticipantTag } from "./participant-dot";

function RemoveControl({ game, onRemove }: { game: ShortlistGame; onRemove: () => void }) {
  const isWide = useIsWide();
  if (isWide) {
    return (
      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${game.name}`} onClick={onRemove}>
        <XIcon />
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`More actions for ${game.name}`}>
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onRemove}>Remove from shortlist</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GameRow({
  game,
  canChange,
  onOpen,
  onRemove,
}: {
  game: ShortlistGame;
  canChange: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="relative isolate flex items-start gap-3 border-b px-1 py-2.5">
      <GameThumbnail imageUrl={game.imageUrl} className="size-14" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start gap-2">
          <span className="min-w-0 flex-1 font-medium break-words">
            <GameNameButton name={game.name} onClick={onOpen} />
          </span>
          <fieldset
            className="m-0 flex min-w-0 shrink-0 items-center gap-3 border-0 p-0 text-sm font-medium tabular-nums"
            aria-label={`Votes for ${game.name}`}
          >
            <span className="flex items-center gap-1">
              <ThumbsUpIcon aria-hidden="true" className="size-4" />
              <span className="sr-only">Thumbs up:</span>
              {game.upCount}
            </span>
            <span className="flex items-center gap-1">
              <ThumbsDownIcon aria-hidden="true" className="size-4" />
              <span className="sr-only">Thumbs down:</span>
              {game.downCount}
            </span>
          </fieldset>
          {canChange && (
            <div className="relative z-10">
              <RemoveControl game={game} onRemove={onRemove} />
            </div>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {playersText(game)} · {playingTimeText(game)}
          {game.addedBy === "organizer" && " · Added by you"}
        </p>
        {game.upVoters.length > 0 && (
          <ul
            aria-label={`Thumbs up from ${game.name}`}
            className="flex flex-wrap items-center gap-x-3 gap-y-0.5"
          >
            {game.upVoters.map((voter) => (
              <li key={voter.participantId}>
                <ParticipantTag name={voter.name} color={voter.color} className="text-xs" />
              </li>
            ))}
          </ul>
        )}
        {game.downVoters.length > 0 && (
          <ul
            aria-label={`Thumbs down from ${game.name}`}
            className="flex flex-wrap items-center gap-x-3 gap-y-0.5"
          >
            {game.downVoters.map((voter) => (
              <li key={voter.participantId} className="flex items-center gap-1">
                <ThumbsDownIcon aria-hidden="true" className="size-3 text-muted-foreground" />
                <ParticipantTag name={voter.name} color={voter.color} className="text-xs" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

export function ShortlistGameList({
  games,
  canChange,
  onRemove,
}: {
  games: ShortlistGame[];
  canChange: boolean;
  onRemove: (game: ShortlistGame) => void;
}) {
  const [openGame, setOpenGame] = useState<ShortlistGame | null>(null);
  return (
    <>
      <ul aria-label="Games in the shortlist">
        {games.map((game) => (
          <GameRow
            key={game.bggId}
            game={game}
            canChange={canChange}
            onOpen={() => setOpenGame(game)}
            onRemove={() => onRemove(game)}
          />
        ))}
      </ul>
      {openGame && <OrganizerGameDetailsDialog game={openGame} onClose={() => setOpenGame(null)} />}
    </>
  );
}

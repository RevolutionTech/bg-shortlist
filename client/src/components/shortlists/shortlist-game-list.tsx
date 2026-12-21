import { EllipsisIcon, XIcon } from "lucide-react";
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
  onRemove,
}: {
  game: ShortlistGame;
  canChange: boolean;
  onRemove: () => void;
}) {
  return (
    <li className="flex flex-col gap-1 border-b px-1 py-2.5">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 font-medium break-words">{game.name}</span>
        <span className="shrink-0 text-sm font-medium tabular-nums">
          {game.votes} {game.votes === 1 ? "vote" : "votes"}
        </span>
        {canChange && <RemoveControl game={game} onRemove={onRemove} />}
      </div>
      <p className="text-sm text-muted-foreground">
        {playersText(game)} · {playingTimeText(game)}
        {game.addedBy === "organizer" && " · Added by you"}
      </p>
      {game.voters.length > 0 && (
        <ul aria-label={`Voters for ${game.name}`} className="flex flex-wrap gap-x-3 gap-y-0.5">
          {game.voters.map((voter) => (
            <li key={voter.participantId}>
              <ParticipantTag name={voter.name} color={voter.color} className="text-xs" />
            </li>
          ))}
        </ul>
      )}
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
  return (
    <ul aria-label="Games in the shortlist">
      {games.map((game) => (
        <GameRow
          key={game.bggId}
          game={game}
          canChange={canChange}
          onRemove={() => onRemove(game)}
        />
      ))}
    </ul>
  );
}

import type { Sort } from "@bg-shortlist/server/games/sorts";
import { ImageOffIcon } from "lucide-react";
import { useState } from "react";
import { GameNameButton, OrganizerGameDetailsDialog } from "@/components/game-details-dialog";
import {
  playersText,
  playingTimeText,
  rankText,
  ratingText,
  SORT_LABELS,
  sortValueText,
  weightText,
  yearText,
} from "@/games/game-display";
import type { GamesView } from "@/games/use-view-preference";
import type { GameSummary } from "@/lib/queries";

type RowProps = { game: GameSummary; sort: Sort; onOpen: () => void };

function CompactRow({ game, sort, onOpen }: RowProps) {
  const sortValue = sortValueText(game, sort);
  return (
    <li className="relative flex items-baseline gap-3 border-b px-1 py-2.5">
      <span className="min-w-0 flex-1 truncate font-medium">
        <GameNameButton name={game.name} onClick={onOpen} />
      </span>
      <span className="shrink-0 text-sm text-muted-foreground">{yearText(game)}</span>
      {sortValue !== null && sort !== "year" && (
        <span className="shrink-0 text-sm font-medium tabular-nums">{sortValue}</span>
      )}
    </li>
  );
}

function ExpandedRow({ game, sort, onOpen }: RowProps) {
  const sortValue = sortValueText(game, sort);
  return (
    <li className="relative flex flex-col gap-1 border-b px-1 py-3">
      <div className="flex items-baseline gap-3">
        <span className="min-w-0 flex-1 font-medium break-words">
          <GameNameButton name={game.name} onClick={onOpen} />
        </span>
        <span className="shrink-0 text-sm text-muted-foreground">{yearText(game)}</span>
      </div>
      {sortValue !== null && sort !== "year" && (
        <p className="text-sm font-medium">
          {SORT_LABELS[sort]}: {sortValue}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {playersText(game)} · {playingTimeText(game)}
      </p>
      <p className="text-sm text-muted-foreground">
        Weight {weightText(game)} · Rating {ratingText(game)} · Rank {rankText(game)}
      </p>
    </li>
  );
}

function GridCard({ game, sort, onOpen }: RowProps) {
  const sortValue = sortValueText(game, sort);
  const [hasImageFailed, setHasImageFailed] = useState(false);
  return (
    <li className="relative flex flex-col gap-1.5">
      {game.imageUrl && !hasImageFailed ? (
        <img
          src={game.imageUrl}
          alt={game.name}
          loading="lazy"
          onError={() => setHasImageFailed(true)}
          className="aspect-square w-full rounded-lg bg-muted object-cover"
        />
      ) : (
        <div
          role="img"
          aria-label={`No image for ${game.name}`}
          className="flex aspect-square w-full items-center justify-center rounded-lg bg-muted text-muted-foreground"
        >
          <ImageOffIcon className="size-6" />
        </div>
      )}
      <p className="text-sm font-medium break-words">
        <GameNameButton name={game.name} onClick={onOpen} />
      </p>
      {sortValue !== null && <p className="text-xs text-muted-foreground">{sortValue}</p>}
    </li>
  );
}

export function GameList({
  games,
  view,
  sort,
}: {
  games: GameSummary[];
  view: GamesView;
  sort: Sort;
}) {
  const [openGame, setOpenGame] = useState<GameSummary | null>(null);
  return (
    <>
      <GameRows games={games} view={view} sort={sort} onOpen={setOpenGame} />
      {openGame && <OrganizerGameDetailsDialog game={openGame} onClose={() => setOpenGame(null)} />}
    </>
  );
}

function GameRows({
  games,
  view,
  sort,
  onOpen,
}: {
  games: GameSummary[];
  view: GamesView;
  sort: Sort;
  onOpen: (game: GameSummary) => void;
}) {
  if (view === "grid") {
    return (
      <ul aria-label="Games" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {games.map((game) => (
          <GridCard key={game.bggId} game={game} sort={sort} onOpen={() => onOpen(game)} />
        ))}
      </ul>
    );
  }
  return (
    <ul aria-label="Games">
      {games.map((game) =>
        view === "expanded" ? (
          <ExpandedRow key={game.bggId} game={game} sort={sort} onOpen={() => onOpen(game)} />
        ) : (
          <CompactRow key={game.bggId} game={game} sort={sort} onOpen={() => onOpen(game)} />
        ),
      )}
    </ul>
  );
}

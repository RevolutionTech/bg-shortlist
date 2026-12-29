import { ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { useState } from "react";
import { GameDetailsDialog, GameNameButton } from "@/components/game-details-dialog";
import { GameThumbnail } from "@/components/game-thumbnail";
import { ParticipantTag } from "@/components/shortlists/participant-dot";
import { Button } from "@/components/ui/button";
import {
  playersText,
  playingTimeText,
  SORT_LABELS,
  sortValueText,
  yearText,
} from "@/games/game-display";
import { type MyVote, type ShareGame, useSharedGameDetails } from "@/lib/participant-queries";
import type { GameSummary } from "@/lib/queries";
import type { ShareSort } from "@/participant/share-search-params";

/** The shape that the shared display helpers of the games page read. */
function asGameSummary(game: ShareGame): GameSummary {
  return {
    bggId: game.bgg_id,
    name: game.name,
    type: null,
    yearPublished: game.year_published,
    imageUrl: game.image_url,
    minPlayers: game.min_players,
    maxPlayers: game.max_players,
    minPlaytimeMinutes: game.min_playtime_minutes,
    maxPlaytimeMinutes: game.max_playtime_minutes,
    bggRating: game.bgg_rating,
    bggRank: game.bgg_rank,
    weight: game.weight,
    myRating: game.my_rating,
    playCount: game.play_count,
    lastPlayedOn: game.last_played_on,
    acquisitionDate: game.acquisition_date,
  };
}

function VoteButton({
  game,
  direction,
  isDisabled,
  onVote,
}: {
  game: ShareGame;
  direction: "up" | "down";
  isDisabled: boolean;
  onVote: (vote: MyVote) => void;
}) {
  const value = direction === "up" ? 1 : -1;
  const isPressed = game.my_vote === value;
  const count = direction === "up" ? game.up_count : game.down_count;
  const Icon = direction === "up" ? ThumbsUpIcon : ThumbsDownIcon;
  return (
    <Button
      type="button"
      variant={isPressed ? "default" : "outline"}
      aria-pressed={isPressed}
      aria-label={`Thumbs ${direction} for ${game.name}`}
      disabled={isDisabled}
      onClick={() => onVote(isPressed ? null : value)}
      className="h-11 min-w-20 flex-1 gap-2 text-base tabular-nums"
    >
      <Icon aria-hidden="true" className="size-5" />
      {count}
    </Button>
  );
}

function GameCard({
  game,
  sort,
  canVote,
  isReadOnly,
  onOpen,
  onVote,
}: {
  game: ShareGame;
  sort: ShareSort;
  onOpen: () => void;
  canVote: boolean;
  isReadOnly: boolean;
  onVote: (vote: MyVote) => void;
}) {
  const summary = asGameSummary(game);
  const sortValue = sort === "votes" ? null : sortValueText(summary, sort);
  return (
    <li className="flex flex-col gap-2 rounded-xl border p-3">
      <div className="relative flex gap-3">
        <GameThumbnail imageUrl={game.image_url} className="size-20" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-baseline gap-2">
            <h3 className="min-w-0 flex-1 font-medium break-words">
              <GameNameButton name={game.name} onClick={onOpen} />
            </h3>
            <span className="shrink-0 text-sm text-muted-foreground">{yearText(summary)}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            {playersText(summary)} · {playingTimeText(summary)}
          </p>
          {sortValue !== null && sort !== "year" && sort !== "votes" && (
            <p className="text-sm font-medium">
              {SORT_LABELS[sort]}: {sortValue}
            </p>
          )}
        </div>
      </div>
      {game.up_voters.length > 0 && (
        <ul aria-label={`Thumbs up from ${game.name}`} className="flex flex-wrap gap-x-3 gap-y-0.5">
          {game.up_voters.map((voter) => (
            <li key={voter.id}>
              <ParticipantTag name={voter.name} color={voter.color} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <VoteButton
          game={game}
          direction="up"
          isDisabled={!canVote || isReadOnly}
          onVote={onVote}
        />
        <VoteButton
          game={game}
          direction="down"
          isDisabled={!canVote || isReadOnly}
          onVote={onVote}
        />
      </div>
    </li>
  );
}

function SharedGameDetailsDialog({
  shareToken,
  game,
  onClose,
}: {
  shareToken: string;
  game: ShareGame;
  onClose: () => void;
}) {
  const details = useSharedGameDetails(shareToken, game.bgg_id);
  return <GameDetailsDialog game={asGameSummary(game)} details={details} onClose={onClose} />;
}

export function ParticipantGameList({
  shareToken,
  games,
  sort,
  canVote,
  isReadOnly,
  onVote,
}: {
  shareToken: string;
  games: ShareGame[];
  sort: ShareSort;
  /** False before the person joins. */
  canVote: boolean;
  /** A past shortlist shows the results and disables the buttons. */
  isReadOnly: boolean;
  onVote: (game: ShareGame, vote: MyVote) => void;
}) {
  const [openGame, setOpenGame] = useState<ShareGame | null>(null);
  return (
    <>
      <ul aria-label="Games" className="flex flex-col gap-3">
        {games.map((game) => (
          <GameCard
            key={game.bgg_id}
            game={game}
            sort={sort}
            canVote={canVote}
            isReadOnly={isReadOnly}
            onOpen={() => setOpenGame(game)}
            onVote={(vote) => onVote(game, vote)}
          />
        ))}
      </ul>
      {openGame && (
        <SharedGameDetailsDialog
          shareToken={shareToken}
          game={openGame}
          onClose={() => setOpenGame(null)}
        />
      )}
    </>
  );
}

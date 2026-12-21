import { ImageOffIcon } from "lucide-react";
import { useState } from "react";
import { ParticipantTag } from "@/components/shortlists/participant-dot";
import { Button } from "@/components/ui/button";
import {
  playersText,
  playingTimeText,
  SORT_LABELS,
  sortValueText,
  yearText,
} from "@/games/game-display";
import type { ShareGame, ShareParticipant } from "@/lib/participant-queries";
import type { GameSummary } from "@/lib/queries";
import type { ShareSort } from "@/participant/share-search-params";

export type GameWithVotes = { game: ShareGame; voters: ShareParticipant[] };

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

function GameImage({ game }: { game: ShareGame }) {
  const [hasImageFailed, setHasImageFailed] = useState(false);
  if (game.image_url && !hasImageFailed) {
    return (
      <img
        src={game.image_url}
        alt=""
        loading="lazy"
        onError={() => setHasImageFailed(true)}
        className="size-20 shrink-0 rounded-lg bg-muted object-cover"
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="flex size-20 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
    >
      <ImageOffIcon className="size-6" />
    </div>
  );
}

function GameCard({
  entry,
  sort,
  isMarked,
  canMark,
  isReadOnly,
  onToggle,
}: {
  entry: GameWithVotes;
  sort: ShareSort;
  isMarked: boolean;
  canMark: boolean;
  isReadOnly: boolean;
  onToggle: () => void;
}) {
  const { game, voters } = entry;
  const summary = asGameSummary(game);
  const sortValue = sort === "votes" ? null : sortValueText(summary, sort);
  return (
    <li className="flex flex-col gap-2 rounded-xl border p-3">
      <div className="flex gap-3">
        <GameImage game={game} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-baseline gap-2">
            <h3 className="min-w-0 flex-1 font-medium break-words">{game.name}</h3>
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
          <p className="text-sm font-medium tabular-nums">
            {voters.length} {voters.length === 1 ? "vote" : "votes"}
          </p>
        </div>
      </div>
      {voters.length > 0 && (
        <ul aria-label={`Voters for ${game.name}`} className="flex flex-wrap gap-x-3 gap-y-0.5">
          {voters.map((voter) => (
            <li key={voter.id}>
              <ParticipantTag name={voter.name} color={voter.color} />
            </li>
          ))}
        </ul>
      )}
      {!isReadOnly && (
        <Button
          type="button"
          variant={isMarked ? "default" : "outline"}
          aria-pressed={isMarked}
          aria-label={`Interested in ${game.name}`}
          disabled={!canMark}
          onClick={onToggle}
          className="h-11 w-full text-base"
        >
          Interested
        </Button>
      )}
    </li>
  );
}

export function ParticipantGameList({
  entries,
  sort,
  markedIds,
  canMark,
  isReadOnly,
  onToggle,
}: {
  entries: GameWithVotes[];
  sort: ShareSort;
  markedIds: Set<number>;
  /** False before the person joins. */
  canMark: boolean;
  /** A past shortlist shows the results and no toggles. */
  isReadOnly: boolean;
  onToggle: (game: ShareGame) => void;
}) {
  return (
    <ul aria-label="Games" className="flex flex-col gap-3">
      {entries.map((entry) => (
        <GameCard
          key={entry.game.bgg_id}
          entry={entry}
          sort={sort}
          isMarked={markedIds.has(entry.game.bgg_id)}
          canMark={canMark}
          isReadOnly={isReadOnly}
          onToggle={() => onToggle(entry.game)}
        />
      ))}
    </ul>
  );
}

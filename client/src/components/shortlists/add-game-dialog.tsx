import { SearchIcon } from "lucide-react";
import { useState } from "react";
import { GameThumbnail } from "@/components/game-thumbnail";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { yearText } from "@/games/game-display";
import { ApiError } from "@/lib/api-error";
import { useGameNameSearch, useShortlistMutations } from "@/lib/shortlist-queries";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { describeShortlistError } from "@/shortlists/shortlist-display";

const SEARCH_DELAY_MILLISECONDS = 300;

export function AddGameDialog({
  shortlistId,
  activeGameIds,
  onClose,
}: {
  shortlistId: string;
  activeGameIds: Set<number>;
  onClose: () => void;
}) {
  const { addGame } = useShortlistMutations(shortlistId);
  const [text, setText] = useState("");
  const search = useDebouncedValue(text.trim(), SEARCH_DELAY_MILLISECONDS);
  const results = useGameNameSearch(search);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function add(bggId: number) {
    setErrorMessage(null);
    try {
      await addGame.mutateAsync(bggId);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? describeShortlistError(error.code, error.body)
          : "Could not add the game. Try again.",
      );
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a game</DialogTitle>
          <DialogDescription>
            Search all games by name. The filter does not apply.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search games to add"
            placeholder="Search by name"
            className="h-10 pl-8"
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        {errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
        {results.isError && (
          <p role="alert" className="text-sm text-destructive">
            Could not search. Try again.
          </p>
        )}
        {search !== "" && results.data?.games.length === 0 && (
          <p className="text-sm text-muted-foreground">No game has this name.</p>
        )}
        <ul aria-label="Search results" className="flex flex-col">
          {(search === "" ? [] : (results.data?.games ?? [])).map((game) => (
            <li key={game.bggId} className="flex items-center gap-3 border-b py-2">
              <GameThumbnail imageUrl={game.imageUrl} className="size-10" />
              <span className="min-w-0 flex-1 break-words">
                {game.name}{" "}
                <span className="text-sm text-muted-foreground">({yearText(game)})</span>
              </span>
              {activeGameIds.has(game.bggId) ? (
                <span className="shrink-0 text-sm text-muted-foreground">Added</span>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Add ${game.name}`}
                  disabled={addGame.isPending}
                  onClick={() => add(game.bggId)}
                >
                  Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

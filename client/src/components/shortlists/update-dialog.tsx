import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError } from "@/lib/api-error";
import { SHORTLIST_LIMIT, type UpdateCheck, useShortlistMutations } from "@/lib/shortlist-queries";
import { describeShortlistError } from "@/shortlists/shortlist-display";

type Available = Extract<UpdateCheck, { updateAvailable: true }>;

function ChangeList({ title, games }: { title: string; games: { bggId: number; name: string }[] }) {
  if (games.length === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">
        {title} ({games.length})
      </h3>
      <ul className="max-h-40 overflow-y-auto rounded-lg border p-2 text-sm">
        {games.map((game) => (
          <li key={game.bggId} className="break-words">
            {game.name}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function UpdateDialog({
  shortlistId,
  update,
  onClose,
}: {
  shortlistId: string;
  update: Available;
  onClose: () => void;
}) {
  const { applyUpdate } = useShortlistMutations(shortlistId);
  const [errorMessage, setErrorMessage] = useState<ReactNode>(null);
  const isTooMany = update.resultCount > SHORTLIST_LIMIT;

  async function apply() {
    setErrorMessage(null);
    try {
      await applyUpdate.mutateAsync();
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? describeShortlistError(error.code, error.body)
          : "Could not update the shortlist. Try again.",
      );
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Update from filter</DialogTitle>
          <DialogDescription>
            Games that you removed by hand come back if the filter matches them. Games that you
            added by hand stay.
          </DialogDescription>
        </DialogHeader>
        <ChangeList title="Games to add" games={update.adds} />
        <ChangeList title="Games to remove" games={update.removes} />
        {isTooMany && (
          <p role="alert" className="text-sm text-destructive">
            Narrow the filter: the list would have {update.resultCount} games. A shortlist holds at
            most {SHORTLIST_LIMIT}.
          </p>
        )}
        {errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={isTooMany || applyUpdate.isPending} onClick={apply}>
            Apply update
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

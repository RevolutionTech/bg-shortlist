import type { FilterDefinition } from "@bg-shortlist/server/filters/definition";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { emptyFilter } from "@/filters/tree";
import { ApiError } from "@/lib/api-error";
import { useGameCount } from "@/lib/queries";
import { SHORTLIST_LIMIT, useShortlistMutations } from "@/lib/shortlist-queries";
import { describeShortlistError, gamesText, todayAsDate } from "@/shortlists/shortlist-display";
import {
  areFieldsComplete,
  nameToSave,
  ShortlistFields,
  type ShortlistFieldValues,
} from "./shortlist-fields";

export type ShortlistSource =
  | { kind: "saved"; id: string; name: string }
  /** `changedFrom` is the name of the saved filter that the organizer changed, if any. */
  | { kind: "filter"; changedFrom: string | null };

export function CreateShortlistDialog({
  source,
  filter,
  hasSearchText,
  onClose,
}: {
  source: ShortlistSource;
  /** The filter on the games page. A saved source is this filter, unchanged. */
  filter: FilterDefinition | undefined;
  hasSearchText: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { create } = useShortlistMutations();
  const today = todayAsDate();
  const [values, setValues] = useState<ShortlistFieldValues>({
    name: "",
    startDate: today,
    endDate: today,
    location: "",
    note: "",
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // The name search is not part of a shortlist, so the count leaves it out.
  const count = useGameCount({ filter, search: undefined });
  const matching = count.data;
  const isTooMany = matching !== undefined && matching > SHORTLIST_LIMIT;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    try {
      const created = await create.mutateAsync({
        name: nameToSave(values),
        startDate: values.startDate,
        endDate: values.endDate,
        location: values.location.trim() || null,
        note: values.note.trim() || null,
        source:
          source.kind === "saved"
            ? { savedFilterId: source.id }
            : { filter: filter ?? emptyFilter() },
      });
      await navigate({ to: "/shortlists/$id", params: { id: created.id } });
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? describeShortlistError(error.code, error.body)
          : "Could not create the shortlist. Try again.",
      );
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Create shortlist</DialogTitle>
            <DialogDescription>
              The shortlist gets a copy of the games that match now.
            </DialogDescription>
          </DialogHeader>
          <ShortlistFields values={values} onChange={setValues} />
          <div className="flex flex-col gap-1 text-sm">
            {source.kind === "saved" ? (
              <p>
                Uses the saved filter <span className="font-medium">{source.name}</span>.
              </p>
            ) : source.changedFrom ? (
              <p>
                Uses the current unsaved filter. It is a changed copy of{" "}
                <span className="font-medium">{source.changedFrom}</span>.
              </p>
            ) : (
              <p>Uses the current filter.</p>
            )}
            {hasSearchText && <p className="text-muted-foreground">The name search is not used.</p>}
            {matching !== undefined && !isTooMany && (
              <p role="status">It will copy {gamesText(matching)}.</p>
            )}
            {isTooMany && (
              <p role="alert" className="text-destructive">
                Narrow the filter: it matches {matching} games. A shortlist holds at most{" "}
                {SHORTLIST_LIMIT}.
              </p>
            )}
          </div>
          {errorMessage && (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!areFieldsComplete(values) || isTooMany || create.isPending}
            >
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

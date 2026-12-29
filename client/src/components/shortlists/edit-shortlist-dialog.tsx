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
import { ApiError } from "@/lib/api-error";
import { type ShortlistDetail, useShortlistMutations } from "@/lib/shortlist-queries";
import { describeShortlistError, generatedShortlistName } from "@/shortlists/shortlist-display";
import {
  areFieldsComplete,
  nameToSave,
  ShortlistFields,
  type ShortlistFieldValues,
} from "./shortlist-fields";

export function EditShortlistDialog({
  shortlist,
  onClose,
}: {
  shortlist: ShortlistDetail;
  onClose: () => void;
}) {
  const { change } = useShortlistMutations(shortlist.id);
  const [values, setValues] = useState<ShortlistFieldValues>({
    // A generated name stays generated, so it follows a new location or date.
    name: shortlist.name === generatedShortlistName(shortlist) ? "" : shortlist.name,
    startDate: shortlist.startDate,
    endDate: shortlist.endDate,
    location: shortlist.location ?? "",
    note: shortlist.note ?? "",
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    try {
      await change.mutateAsync({
        name: nameToSave(values),
        startDate: values.startDate,
        endDate: values.endDate,
        location: values.location.trim() || null,
        note: values.note.trim() || null,
      });
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? describeShortlistError(error.code, error.body)
          : "Could not save. Try again.",
      );
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Edit details</DialogTitle>
            <DialogDescription>
              {shortlist.phase === "open" &&
                "If you set the end date before today, the shortlist becomes Past at once."}
              {shortlist.phase === "draft" && "Change the name, the dates, the place, or the note."}
            </DialogDescription>
          </DialogHeader>
          <ShortlistFields values={values} onChange={setValues} />
          {errorMessage && (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!areFieldsComplete(values) || change.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

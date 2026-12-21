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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api-error";
import { useFilterUsages } from "@/lib/queries";

/** A plain message for an error of the saved filter routes. */
export function describeSaveError(error: unknown, nameOf: (id: string) => string): string {
  if (error instanceof ApiError) {
    const body = error.body as { path?: string[] } | null;
    switch (error.code) {
      case "name_taken":
        return "A saved filter with this name exists. Choose another name.";
      case "reference_cycle":
        return `The saved filters would refer to each other in a loop: ${(body?.path ?? []).map(nameOf).join(" → ")}. Remove one of the saved filters from this filter.`;
      case "unknown_filter":
        return "This filter uses a saved filter that does not exist any more. Remove it and try again.";
      case "invalid_request":
        return "The filter or the name is not valid.";
    }
  }
  return "Could not save the filter. Try again.";
}

export function NameDialog({
  title,
  description,
  confirmLabel,
  initialName,
  onSubmit,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  initialName: string;
  /** Returns an error message to show, or null when it worked. */
  onSubmit: (name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setErrorMessage(await onSubmit(name.trim()));
    setIsSaving(false);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="saved-filter-name">Name</Label>
            <Input
              id="saved-filter-name"
              value={name}
              maxLength={100}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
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
            <Button type="submit" disabled={name.trim() === "" || isSaving}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDialog({
  filter,
  onDelete,
  onClose,
}: {
  filter: { id: string; name: string };
  /** Returns an error message to show, or null when it worked. */
  onDelete: () => Promise<string | null>;
  onClose: () => void;
}) {
  const usages = useFilterUsages(filter.id);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const isUsed =
    usages.data !== undefined &&
    (usages.data.filters.length > 0 || usages.data.shortlists.length > 0);

  async function handleDelete() {
    setIsDeleting(true);
    const message = await onDelete();
    setIsDeleting(false);
    if (message) {
      setErrorMessage(message);
      await usages.refetch();
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete “{filter.name}”?</DialogTitle>
          <DialogDescription>
            {isUsed
              ? "You cannot delete this filter while it is in use."
              : "This cannot be undone."}
          </DialogDescription>
        </DialogHeader>
        {usages.isPending && (
          <p className="text-sm text-muted-foreground">Checking where it is used…</p>
        )}
        {usages.isError && (
          <p role="alert" className="text-sm text-destructive">
            Could not check where this filter is used.
          </p>
        )}
        {usages.data && isUsed && (
          <div className="flex flex-col gap-3 text-sm">
            {usages.data.filters.length > 0 && (
              <div>
                <p className="font-medium">Used by these saved filters</p>
                <ul className="list-disc pl-5">
                  {usages.data.filters.map((usedBy) => (
                    <li key={usedBy.id}>{usedBy.name}</li>
                  ))}
                </ul>
              </div>
            )}
            {usages.data.shortlists.length > 0 && (
              <div>
                <p className="font-medium">Used by these shortlists</p>
                <ul className="list-disc pl-5">
                  {usages.data.shortlists.map((shortlist) => (
                    <li key={shortlist.id}>
                      {shortlist.name} ({shortlist.phase})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        {errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {isUsed ? "Close" : "Cancel"}
          </Button>
          {usages.data && !isUsed && (
            <Button variant="destructive" disabled={isDeleting} onClick={handleDelete}>
              Delete filter
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

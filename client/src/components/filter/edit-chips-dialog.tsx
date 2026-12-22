import type { CriterionName } from "@bg-shortlist/server/filters/definition";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { CRITERIA } from "@/filters/criteria";

export function EditChipsDialog({
  chosen,
  onSave,
  onClose,
}: {
  chosen: CriterionName[];
  /** Returns an error message to show, or null when it worked. */
  onSave: (criteria: CriterionName[]) => Promise<string | null>;
  onClose: () => void;
}) {
  const idPrefix = useId();
  const [selected, setSelected] = useState<CriterionName[]>(chosen);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSave() {
    setIsSaving(true);
    // The chips keep the order of the criteria table.
    const ordered = CRITERIA.map((criterion) => criterion.name).filter((name) =>
      selected.includes(name),
    );
    setErrorMessage(await onSave(ordered));
    setIsSaving(false);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit chips</DialogTitle>
          <DialogDescription>Choose the criteria that get a quick chip.</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {CRITERIA.map((criterion) => (
            <li key={criterion.name} className="flex items-center gap-2">
              <Checkbox
                id={`${idPrefix}-${criterion.name}`}
                checked={selected.includes(criterion.name)}
                onCheckedChange={(checked) =>
                  setSelected((current) =>
                    checked === true
                      ? [...current, criterion.name]
                      : current.filter((name) => name !== criterion.name),
                  )
                }
              />
              <Label htmlFor={`${idPrefix}-${criterion.name}`} className="font-normal">
                {criterion.label}
              </Label>
            </li>
          ))}
        </ul>
        {errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={isSaving} onClick={handleSave}>
            Save chips
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

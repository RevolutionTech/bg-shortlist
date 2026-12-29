import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { generatedShortlistName } from "@/shortlists/shortlist-display";

export type ShortlistFieldValues = {
  /** Empty means that the location and the dates make the name. */
  name: string;
  startDate: string;
  endDate: string;
  location: string;
  note: string;
};

export const isEndBeforeStart = (values: ShortlistFieldValues) =>
  values.startDate !== "" && values.endDate !== "" && values.endDate < values.startDate;

export const areFieldsComplete = (values: ShortlistFieldValues) =>
  values.startDate !== "" && values.endDate !== "" && !isEndBeforeStart(values);

/** The name that the organizer typed, or else the one from the location and the dates. */
export const nameToSave = (values: ShortlistFieldValues) =>
  values.name.trim() || generatedShortlistName(values);

/** The name, the dates, the location and the note. Create and edit use the same fields. */
export function ShortlistFields({
  values,
  onChange,
}: {
  values: ShortlistFieldValues;
  onChange: (values: ShortlistFieldValues) => void;
}) {
  const set = (changes: Partial<ShortlistFieldValues>) => onChange({ ...values, ...changes });
  const generatedName = isEndBeforeStart(values) ? "" : generatedShortlistName(values);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="shortlist-name">Name</Label>
        <Input
          id="shortlist-name"
          value={values.name}
          maxLength={100}
          placeholder={generatedName}
          aria-describedby="shortlist-name-hint"
          autoFocus
          onChange={(event) => set({ name: event.target.value })}
        />
        <p id="shortlist-name-hint" className="text-xs text-muted-foreground">
          Leave it empty to use the location and the dates.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="shortlist-start">Start date</Label>
          <Input
            id="shortlist-start"
            type="date"
            value={values.startDate}
            onChange={(event) => set({ startDate: event.target.value })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="shortlist-end">End date</Label>
          <Input
            id="shortlist-end"
            type="date"
            value={values.endDate}
            onChange={(event) => set({ endDate: event.target.value })}
          />
        </div>
      </div>
      {isEndBeforeStart(values) && (
        <p role="alert" className="text-sm text-destructive">
          The end date must not be before the start date.
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="shortlist-location">Location (optional)</Label>
        <Input
          id="shortlist-location"
          value={values.location}
          maxLength={200}
          onChange={(event) => set({ location: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="shortlist-note">Note (optional)</Label>
        <Textarea
          id="shortlist-note"
          value={values.note}
          maxLength={2000}
          rows={3}
          onChange={(event) => set({ note: event.target.value })}
        />
      </div>
    </div>
  );
}

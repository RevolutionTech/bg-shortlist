import type { FilterDefinition } from "@bg-shortlist/server/filters/definition";
import { ChevronDownIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { type AvailableOption, useAvailableValues } from "@/lib/queries";

export type PickerItem<Id extends string | number> = { id: Id; label: string };

const MAX_SHOWN_ITEMS = 100;
const OTHER_GROUP = "Other";

/** Family names start with their group: "Series: Pandemic". */
export function groupOf(label: string) {
  const separator = label.indexOf(": ");
  return separator > 0 ? label.slice(0, separator) : OTHER_GROUP;
}

type Props<Id extends string | number> = {
  /** Names the picker for screen readers, such as "mechanics". */
  noun: string;
  items: PickerItem<Id>[];
  selected: Id[];
  onChange: (selected: Id[]) => void;
  grouped?: boolean;
  /** When set, the picker offers "Only values with results". */
  availableOption?: AvailableOption;
  /** The filter without the criterion that the form edits. */
  otherFilter?: FilterDefinition | undefined;
  searchText?: string | undefined;
};

export function ValuePicker<Id extends string | number>({
  noun,
  items,
  selected,
  onChange,
  grouped = false,
  availableOption,
  otherFilter,
  searchText,
}: Props<Id>) {
  const [query, setQuery] = useState("");
  const [onlyWithResults, setOnlyWithResults] = useState(false);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const toggleId = useId();

  const available = useAvailableValues({
    option: availableOption ?? "mechanic",
    filter: otherFilter,
    search: searchText,
    enabled: onlyWithResults && availableOption !== undefined,
  });
  const gameCounts = useMemo(
    () => new Map((available.data ?? []).map((entry) => [entry.value, entry.gameCount])),
    [available.data],
  );

  const labelOf = useMemo(() => new Map(items.map((item) => [item.id, item.label])), [items]);
  const visibleItems = useMemo(() => {
    const words = query.trim().toLowerCase();
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(words) && (!onlyWithResults || gameCounts.has(item.id)),
    );
  }, [items, query, onlyWithResults, gameCounts]);

  const shownItems = visibleItems.slice(0, MAX_SHOWN_ITEMS);
  const groups = useMemo(() => {
    const byGroup = new Map<string, PickerItem<Id>[]>();
    for (const item of grouped ? visibleItems : []) {
      const name = groupOf(item.label);
      byGroup.set(name, [...(byGroup.get(name) ?? []), item]);
    }
    return [...byGroup.entries()].sort(([first], [second]) => {
      if (first === OTHER_GROUP) return 1;
      if (second === OTHER_GROUP) return -1;
      return first.localeCompare(second);
    });
  }, [grouped, visibleItems]);

  function toggle(id: Id, isChecked: boolean) {
    onChange(isChecked ? [...selected, id] : selected.filter((value) => value !== id));
  }

  function renderItem(item: PickerItem<Id>) {
    const count = gameCounts.get(item.id);
    const checkboxId = `${toggleId}-${String(item.id)}`;
    return (
      <li key={String(item.id)} className="flex items-center gap-2 py-1">
        <Checkbox
          id={checkboxId}
          checked={selected.includes(item.id)}
          onCheckedChange={(checked) => toggle(item.id, checked === true)}
        />
        <Label htmlFor={checkboxId} className="flex-1 font-normal">
          {item.label}
        </Label>
        {onlyWithResults && count !== undefined && (
          <span className="text-xs text-muted-foreground">{count} games</span>
        )}
      </li>
    );
  }

  const isSearching = query.trim() !== "";
  const isLoadingAvailable = onlyWithResults && available.isPending;

  return (
    <div className="flex flex-col gap-3">
      {selected.length > 0 && (
        <ul aria-label={`Selected ${noun}`} className="flex flex-wrap gap-1.5">
          {selected.map((id) => (
            <li key={String(id)}>
              <Badge variant="secondary" className="h-6 gap-1 pr-1">
                {labelOf.get(id) ?? String(id)}
                <button
                  type="button"
                  aria-label={`Remove ${labelOf.get(id) ?? String(id)}`}
                  className="rounded-full p-0.5 hover:bg-foreground/10"
                  onClick={() => toggle(id, false)}
                >
                  <XIcon />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      )}

      <Input
        type="search"
        aria-label={`Search ${noun}`}
        placeholder={`Search ${noun}`}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />

      {availableOption && (
        <div className="flex items-center gap-2">
          <Switch
            id={`${toggleId}-only`}
            checked={onlyWithResults}
            onCheckedChange={setOnlyWithResults}
            aria-label="Only values with results"
          />
          <Label htmlFor={`${toggleId}-only`} className="font-normal">
            Only values with results
          </Label>
        </div>
      )}

      {isLoadingAvailable && <p className="text-sm text-muted-foreground">Loading…</p>}
      {onlyWithResults && available.isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not load the counts.
        </p>
      )}

      {visibleItems.length === 0 && !isLoadingAvailable && (
        <p className="text-sm text-muted-foreground">No values to show.</p>
      )}

      {grouped && !isSearching ? (
        <ul className="flex flex-col">
          {groups.map(([name, groupItems]) => {
            const isOpen = openGroups.has(name);
            const selectedCount = groupItems.filter((item) => selected.includes(item.id)).length;
            return (
              <li key={name} className="border-b last:border-b-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  className="flex w-full items-center gap-1 py-2 text-left text-sm font-medium"
                  onClick={() =>
                    setOpenGroups((current) => {
                      const next = new Set(current);
                      if (isOpen) next.delete(name);
                      else next.add(name);
                      return next;
                    })
                  }
                >
                  {isOpen ? (
                    <ChevronDownIcon className="size-4" />
                  ) : (
                    <ChevronRightIcon className="size-4" />
                  )}
                  <span className="flex-1">{name}</span>
                  {selectedCount > 0 && <Badge variant="secondary">{selectedCount}</Badge>}
                  <span className="text-xs font-normal text-muted-foreground">
                    {groupItems.length}
                  </span>
                </button>
                {isOpen && <ul className="pb-2 pl-5">{groupItems.map(renderItem)}</ul>}
              </li>
            );
          })}
        </ul>
      ) : (
        <ul>{shownItems.map(renderItem)}</ul>
      )}

      {(!grouped || isSearching) && visibleItems.length > MAX_SHOWN_ITEMS && (
        <p className="text-sm text-muted-foreground">
          Showing the first {MAX_SHOWN_ITEMS} of {visibleItems.length}. Type more to narrow the
          list.
        </p>
      )}
    </div>
  );
}

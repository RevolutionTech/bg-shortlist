import { SORTS } from "@bg-shortlist/server/games/sorts";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SORT_LABELS } from "@/games/game-display";
import type { ShortlistSort, SortDirection } from "@/lib/shortlist-queries";

const SORT_CHOICES: ShortlistSort[] = ["votes", ...SORTS];
const sortLabel = (sort: ShortlistSort) => (sort === "votes" ? "Votes" : SORT_LABELS[sort]);

/** The sort choice of a shortlist, and the button that flips the direction. */
export function SortControl({
  sort,
  direction,
  onSortChange,
  onDirectionChange,
}: {
  sort: ShortlistSort;
  direction: SortDirection;
  onSortChange: (sort: ShortlistSort) => void;
  onDirectionChange: (direction: SortDirection) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label className="sr-only" htmlFor="shortlist-sort">
        Sort by
      </label>
      <select
        id="shortlist-sort"
        value={sort}
        onChange={(event) => onSortChange(event.target.value as ShortlistSort)}
        className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-2 text-base md:flex-none md:text-sm"
      >
        {SORT_CHOICES.map((value) => (
          <option key={value} value={value}>
            {sortLabel(value)}
          </option>
        ))}
      </select>
      <Button
        variant="outline"
        size="icon"
        aria-label={
          direction === "asc"
            ? "Ascending. Switch to descending."
            : "Descending. Switch to ascending."
        }
        onClick={() => onDirectionChange(direction === "asc" ? "desc" : "asc")}
      >
        {direction === "asc" ? <ArrowUpIcon /> : <ArrowDownIcon />}
      </Button>
    </div>
  );
}

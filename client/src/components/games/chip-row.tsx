import type { CriterionName } from "@bg-shortlist/server/filters/definition";
import { PlusIcon, Settings2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Chip } from "@/filters/chips";
import { criterionLabel } from "@/filters/criteria";
import { describeCriterion, type NameLookup } from "@/filters/summary";
import { cn } from "@/lib/utils";

export function ChipRow({
  chips,
  names,
  onOpen,
  onClear,
  onEditChips,
}: {
  chips: Chip[];
  names: NameLookup;
  onOpen: (chip: Chip) => void;
  onClear: (chip: Extract<Chip, { kind: "active" }>) => void;
  onEditChips: () => void;
}) {
  return (
    <ul aria-label="Quick filters" className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => {
        if (chip.kind === "empty") {
          return (
            <li key={`empty-${chip.criterion as CriterionName}`}>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full border-dashed"
                onClick={() => onOpen(chip)}
              >
                <PlusIcon /> {criterionLabel(chip.criterion)}
              </Button>
            </li>
          );
        }
        const text = describeCriterion(chip.node, names);
        return (
          <li
            key={`active-${chip.path.join(".")}`}
            className="inline-flex items-center rounded-full bg-secondary text-secondary-foreground"
          >
            <button
              type="button"
              aria-label={`Edit ${chip.node.not ? "NOT " : ""}${text}`}
              className={cn("h-7 rounded-l-full pr-1 pl-3 text-[0.8rem] font-medium")}
              onClick={() => onOpen(chip)}
            >
              {chip.node.not && <span className="mr-1 font-bold text-destructive">NOT</span>}
              {text}
            </button>
            <button
              type="button"
              aria-label={`Clear ${chip.node.not ? "NOT " : ""}${text}`}
              className="mr-1 inline-flex size-6 items-center justify-center rounded-full hover:bg-foreground/10"
              onClick={() => onClear(chip)}
            >
              <XIcon className="size-3.5" />
            </button>
          </li>
        );
      })}
      <li>
        <Button variant="ghost" size="sm" onClick={onEditChips}>
          <Settings2Icon /> Edit chips
        </Button>
      </li>
    </ul>
  );
}

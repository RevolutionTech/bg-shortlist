import type { CriterionName, GroupNode } from "@bg-shortlist/server/filters/definition";
import { StarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CRITERIA } from "@/filters/criteria";
import { listGroups, type NodePath } from "@/filters/tree";
import type { SavedFilterSummary } from "@/lib/queries";

export function CriterionPickerDialog({
  onPick,
  onClose,
}: {
  onPick: (criterion: CriterionName) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a criterion</DialogTitle>
          <DialogDescription>Choose what the games must match.</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-1.5">
          {CRITERIA.map((criterion) => (
            <li key={criterion.name}>
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => onPick(criterion.name)}
              >
                {criterion.label}
              </Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

export function SavedFilterPickerDialog({
  title,
  description,
  filters,
  isLoading,
  onPick,
  onToggleFavourite,
  favouriteFailed = false,
  onClose,
}: {
  title: string;
  description: string;
  filters: SavedFilterSummary[];
  isLoading: boolean;
  onPick: (filter: SavedFilterSummary) => void;
  /** When given, each row has a star button. Without it, a favourite shows a plain star. */
  onToggleFavourite?: (filter: SavedFilterSummary) => void;
  favouriteFailed?: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!isLoading && filters.length === 0 && (
          <p className="text-sm text-muted-foreground">There are no saved filters to choose.</p>
        )}
        {favouriteFailed && (
          <p role="alert" className="text-sm text-destructive">
            Could not change the favourite. Try again.
          </p>
        )}
        <ul className="flex flex-col gap-1.5">
          {filters.map((filter) => (
            <li key={filter.id} className="flex gap-1.5">
              <Button
                variant="outline"
                className="min-w-0 flex-1 justify-start"
                onClick={() => onPick(filter)}
              >
                {!onToggleFavourite && filter.isFavourite && (
                  <StarIcon aria-hidden className="size-3.5 shrink-0 fill-current" />
                )}
                <span className="truncate">{filter.name}</span>
              </Button>
              {onToggleFavourite && (
                <Button
                  variant="outline"
                  className="size-10 shrink-0 sm:size-8"
                  aria-label={`${filter.isFavourite ? "Remove" : "Add"} ${filter.name} ${filter.isFavourite ? "from" : "to"} favourites`}
                  aria-pressed={filter.isFavourite}
                  onClick={() => onToggleFavourite(filter)}
                >
                  <StarIcon aria-hidden className={filter.isFavourite ? "fill-current" : ""} />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

export function MoveDialog({
  root,
  from,
  itemText,
  isTargetAllowed,
  onMove,
  onClose,
}: {
  root: GroupNode;
  from: NodePath;
  itemText: string;
  isTargetAllowed: (target: NodePath) => boolean;
  onMove: (target: NodePath) => void;
  onClose: () => void;
}) {
  const parentPath = from.slice(0, -1);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Move to…</DialogTitle>
          <DialogDescription>Choose the group for: {itemText}</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-1.5">
          {listGroups(root).map((entry) => {
            const isCurrent =
              entry.path.length === parentPath.length &&
              entry.path.every((index, position) => index === parentPath[position]);
            return (
              <li key={entry.path.join(".")}>
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  style={{ paddingLeft: `${0.625 + (entry.depth - 1) * 0.75}rem` }}
                  disabled={isCurrent || !isTargetAllowed(entry.path)}
                  onClick={() => onMove(entry.path)}
                >
                  {entry.label}
                  {isCurrent && " (current group)"}
                </Button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

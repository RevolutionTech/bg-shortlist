import {
  type CriterionName,
  type CriterionNode,
  type FilterDefinition,
  filterDefinitionSchema,
} from "@bg-shortlist/server/filters/definition";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { criterionLabel } from "@/filters/criteria";
import { useFilterOptions } from "@/lib/queries";
import {
  BestPlayerCountForm,
  CategoryForm,
  CollectionForm,
  CollectionStatusForm,
  FamilyForm,
  type FormContext,
  GameTypeForm,
  InventoryLocationForm,
  MechanicForm,
  OfficialPlayerCountForm,
  PlayCountForm,
  PlayingTimeForm,
  PrimaryPublisherForm,
  RecommendedPlayerCountForm,
  TagsForm,
  YearForm,
} from "./criterion-forms";

/** The shared definition decides when a criterion is valid. */
function isValidCriterion(node: CriterionNode) {
  return filterDefinitionSchema.safeParse({
    version: 1,
    root: { kind: "group", operator: "and", not: false, children: [node] },
  }).success;
}

type FormProps = {
  criterion: CriterionName;
  initial: CriterionNode | undefined;
  context: FormContext;
  onChange: (node: CriterionNode | null) => void;
};

// The initial node has the criterion of the form, so the casts only narrow its type.
function CriterionForm({ criterion, initial, context, onChange }: FormProps) {
  const shared = { context, onChange };
  switch (criterion) {
    case "gameType":
      return <GameTypeForm {...shared} initial={initial as never} />;
    case "collectionStatus":
      return <CollectionStatusForm {...shared} initial={initial as never} />;
    case "primaryPublisher":
      return <PrimaryPublisherForm {...shared} initial={initial as never} />;
    case "category":
      return <CategoryForm {...shared} initial={initial as never} />;
    case "mechanic":
      return <MechanicForm {...shared} initial={initial as never} />;
    case "family":
      return <FamilyForm {...shared} initial={initial as never} />;
    case "yearPublished":
      return <YearForm {...shared} initial={initial as never} />;
    case "playingTime":
      return <PlayingTimeForm {...shared} initial={initial as never} />;
    case "inventoryLocation":
      return <InventoryLocationForm {...shared} initial={initial as never} />;
    case "playCount":
      return <PlayCountForm {...shared} initial={initial as never} />;
    case "officialPlayerCount":
      return <OfficialPlayerCountForm {...shared} initial={initial as never} />;
    case "recommendedPlayerCount":
      return <RecommendedPlayerCountForm {...shared} initial={initial as never} />;
    case "bestPlayerCount":
      return <BestPlayerCountForm {...shared} initial={initial as never} />;
    case "tags":
      return <TagsForm {...shared} initial={initial as never} />;
    case "collection":
      return <CollectionForm {...shared} initial={initial as never} />;
  }
}

export function CriterionSheet({
  criterion,
  initial,
  otherFilter,
  searchText,
  onConfirm,
  onCancel,
}: {
  criterion: CriterionName;
  /** The criterion to edit. Empty when the sheet adds a new criterion. */
  initial: CriterionNode | undefined;
  /** The whole filter, without the criterion that is edited. */
  otherFilter: FilterDefinition | undefined;
  searchText: string | undefined;
  onConfirm: (node: CriterionNode) => void;
  onCancel: () => void;
}) {
  const options = useFilterOptions();
  const [node, setNode] = useState<CriterionNode | null>(null);
  const label = criterionLabel(criterion);
  const canConfirm = node !== null && isValidCriterion(node);

  return (
    <Sheet open onOpenChange={(open) => !open && onCancel()}>
      <SheetContent
        side="right"
        className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-none md:data-[side=right]:w-[32rem]"
      >
        <SheetHeader>
          <SheetTitle>{initial ? `Edit: ${label}` : `Add: ${label}`}</SheetTitle>
          <SheetDescription>
            {initial ? "Change the values, then confirm." : "Choose the values, then confirm."}
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4">
          {options.isError && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              Could not load the lists of values.
            </p>
          )}
          <CriterionForm
            criterion={criterion}
            initial={initial}
            context={{ options: options.data, otherFilter, searchText }}
            onChange={setNode}
          />
        </div>
        <SheetFooter className="flex-row justify-end gap-2 border-t">
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button disabled={!canConfirm} onClick={() => node && onConfirm(node)}>
            Confirm
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

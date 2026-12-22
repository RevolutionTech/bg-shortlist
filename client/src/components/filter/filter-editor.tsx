import type {
  CriterionName,
  FilterDefinition,
  FilterNode,
  GroupNode,
} from "@bg-shortlist/server/filters/definition";
import {
  type CollisionDetection,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  EllipsisIcon,
  GripVerticalIcon,
  MoveIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { describeLeaf, type NameLookup, summarizeFilter } from "@/filters/summary";
import {
  addChild,
  canAddGroup,
  canAddNode,
  listGroups,
  moveNode,
  type NodePath,
  newGroup,
  nodeAt,
  orderedChildren,
  removeNode,
  setOperator,
  toggleNot,
} from "@/filters/tree";
import type { SavedFilter, SavedFilterSummary } from "@/lib/queries";
import { useIsWide } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { CriterionPickerDialog, MoveDialog, SavedFilterPickerDialog } from "./pick-dialogs";
import { SavedFilterMenu } from "./saved-filter-menu";

const pathKey = (path: NodePath) => path.join(".");
const pathFromKey = (key: string): NodePath => (key === "" ? [] : key.split(".").map(Number));

// The innermost group under the pointer wins. A keyboard drag has no pointer, so the closest
// group wins.
const innermostGroup: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const candidates = hits.length > 0 ? hits : closestCenter(args);
  const groupHits = candidates.filter((hit) => String(hit.id).startsWith("group:"));
  return [...groupHits].sort((first, second) => String(second.id).length - String(first.id).length);
};

type Actions = {
  root: GroupNode;
  names: NameLookup;
  change: (root: GroupNode) => void;
  addCriterion: (parent: NodePath) => void;
  addSavedFilter: (parent: NodePath) => void;
  editCriterion: (path: NodePath) => void;
  requestMove: (path: NodePath) => void;
};

function IconButton({
  label,
  onClick,
  children,
  pressed,
  disabled,
}: {
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <Button
      variant={pressed ? "default" : "outline"}
      size="icon-sm"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      title={label}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function DragHandle({ id, label }: { id: string; label: string }) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id });
  return (
    <button
      type="button"
      ref={setNodeRef}
      aria-label={label}
      className="inline-flex size-7 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
      {...attributes}
      {...listeners}
    >
      <GripVerticalIcon className="size-4" />
    </button>
  );
}

function MoreActionsMenu({
  label,
  removeLabel,
  onEdit,
  onMove,
  onRemove,
}: {
  label: string;
  removeLabel: string;
  onEdit?: () => void;
  onMove: () => void;
  onRemove: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon-sm" aria-label={`More actions for ${label}`}>
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onEdit && (
          <DropdownMenuItem onSelect={onEdit}>
            <PencilIcon /> Edit
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onMove}>
          <MoveIcon /> Move to…
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={onRemove}>
          <Trash2Icon /> {removeLabel}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NodeRow({ node, path, actions }: { node: FilterNode; path: NodePath; actions: Actions }) {
  const isWide = useIsWide();
  const text = describeLeaf(node, actions.names);
  const withoutNot = node.not ? text.replace(/^NOT /, "") : text;
  const edit = node.kind === "criterion" ? () => actions.editCriterion(path) : undefined;
  const move = () => actions.requestMove(path);
  const remove = () => actions.change(removeNode(actions.root, path));
  const notBadge = node.not && <span className="mr-1 font-semibold text-destructive">NOT</span>;
  return (
    <li
      className={cn(
        "flex items-center rounded-lg border bg-card",
        isWide ? "flex-wrap gap-1.5 p-1.5" : "gap-1 p-1",
      )}
    >
      <DragHandle id={`node:${pathKey(path)}`} label={`Drag ${withoutNot}`} />
      {!isWide && edit ? (
        <button
          type="button"
          aria-label={`Edit ${withoutNot}`}
          className="min-w-0 flex-1 rounded-md px-1 py-1 text-left text-sm break-words hover:bg-muted"
          onClick={edit}
        >
          {notBadge}
          {withoutNot}
        </button>
      ) : (
        <span className="min-w-0 flex-1 basis-32 px-1 text-sm break-words">
          {notBadge}
          {withoutNot}
        </span>
      )}
      <IconButton
        label={`NOT for ${withoutNot}`}
        pressed={node.not}
        onClick={() => actions.change(toggleNot(actions.root, path))}
      >
        <span className="text-[0.65rem] font-bold">NOT</span>
      </IconButton>
      {isWide ? (
        <>
          {edit && (
            <IconButton label={`Edit ${withoutNot}`} onClick={edit}>
              <PencilIcon />
            </IconButton>
          )}
          <IconButton label={`Move ${withoutNot}`} onClick={move}>
            <MoveIcon />
          </IconButton>
          <IconButton label={`Remove ${withoutNot}`} onClick={remove}>
            <Trash2Icon />
          </IconButton>
        </>
      ) : (
        <MoreActionsMenu
          label={withoutNot}
          removeLabel="Remove"
          onEdit={edit}
          onMove={move}
          onRemove={remove}
        />
      )}
    </li>
  );
}

function GroupBlock({
  group,
  path,
  label,
  actions,
}: {
  group: GroupNode;
  path: NodePath;
  label: string;
  actions: Actions;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `group:${pathKey(path)}` });
  const isWide = useIsWide();
  const isMain = path.length === 0;
  const groupLabels = new Map(
    listGroups(actions.root).map((entry) => [pathKey(entry.path), entry.label]),
  );

  return (
    <section
      ref={setNodeRef}
      aria-label={label}
      className={cn(
        "flex flex-col rounded-xl border",
        isWide ? "gap-2 p-2" : "gap-1 p-1",
        !isMain && "bg-muted/40",
        isOver && "ring-2 ring-ring",
      )}
    >
      <div className={cn("flex items-center", isWide ? "flex-wrap gap-1.5" : "gap-1")}>
        {!isMain && <DragHandle id={`node:${pathKey(path)}`} label={`Drag ${label}`} />}
        <h3 className="mr-auto min-w-0 truncate px-1 text-sm font-semibold">{label}</h3>
        <fieldset
          className="flex shrink-0 items-center gap-1"
          aria-label={`How the items of ${label} combine`}
        >
          <IconButton
            label={`AND in ${label}`}
            pressed={group.operator === "and"}
            onClick={() => actions.change(setOperator(actions.root, path, "and"))}
          >
            <span className="text-[0.65rem] font-bold">AND</span>
          </IconButton>
          <IconButton
            label={`OR in ${label}`}
            pressed={group.operator === "or"}
            onClick={() => actions.change(setOperator(actions.root, path, "or"))}
          >
            <span className="text-[0.65rem] font-bold">OR</span>
          </IconButton>
          <IconButton
            label={`NOT for ${label}`}
            pressed={group.not}
            onClick={() => actions.change(toggleNot(actions.root, path))}
          >
            <span className="text-[0.65rem] font-bold">NOT</span>
          </IconButton>
        </fieldset>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {isWide ? (
              <Button variant="outline" size="sm" aria-label={`Add to ${label}`}>
                <PlusIcon /> Add
              </Button>
            ) : (
              <Button variant="outline" size="icon-sm" aria-label={`Add to ${label}`}>
                <PlusIcon />
              </Button>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              disabled={!canAddNode(actions.root)}
              onSelect={() => actions.addCriterion(path)}
            >
              Add criterion
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canAddNode(actions.root)}
              onSelect={() => actions.addSavedFilter(path)}
            >
              Add saved filter
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canAddGroup(actions.root, path)}
              onSelect={() => actions.change(addChild(actions.root, path, newGroup()))}
            >
              Add group
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {!isMain &&
          (isWide ? (
            <>
              <IconButton label={`Move ${label}`} onClick={() => actions.requestMove(path)}>
                <MoveIcon />
              </IconButton>
              <IconButton
                label={`Remove ${label}`}
                onClick={() => actions.change(removeNode(actions.root, path))}
              >
                <Trash2Icon />
              </IconButton>
            </>
          ) : (
            <MoreActionsMenu
              label={label}
              removeLabel="Remove group"
              onMove={() => actions.requestMove(path)}
              onRemove={() => actions.change(removeNode(actions.root, path))}
            />
          ))}
      </div>

      {group.children.length === 0 ? (
        <p className="px-1 py-2 text-sm text-muted-foreground">
          Empty. Add a criterion, a group or a saved filter.
        </p>
      ) : (
        <ul className={cn("flex flex-col", isWide ? "gap-2" : "gap-1")}>
          {orderedChildren(group).map(({ node: child, index }) => {
            const childPath = [...path, index];
            return child.kind === "group" ? (
              <li key={pathKey(childPath)}>
                <GroupBlock
                  group={child}
                  path={childPath}
                  label={groupLabels.get(pathKey(childPath)) ?? "Group"}
                  actions={actions}
                />
              </li>
            ) : (
              <NodeRow key={pathKey(childPath)} node={child} path={childPath} actions={actions} />
            );
          })}
        </ul>
      )}
    </section>
  );
}

type Picker =
  | { kind: "criterion"; parent: NodePath }
  | { kind: "savedFilter"; parent: NodePath }
  | { kind: "move"; from: NodePath };

export function FilterEditor({
  definition,
  onChange,
  names,
  count,
  loadedFilter,
  isChanged,
  savedFilters,
  isLoadingSavedFilters,
  onLoadSavedFilter,
  onUnloadSavedFilter,
  onAddCriterion,
  onEditCriterion,
  onClear,
  onClose,
}: {
  definition: FilterDefinition;
  onChange: (definition: FilterDefinition) => void;
  names: NameLookup;
  count: { text: string };
  loadedFilter: { id: string; name: string } | undefined;
  isChanged: boolean;
  savedFilters: SavedFilterSummary[];
  isLoadingSavedFilters: boolean;
  onLoadSavedFilter: (filter: SavedFilter) => void;
  onUnloadSavedFilter: () => void;
  onAddCriterion: (criterion: CriterionName, parent: NodePath) => void;
  onEditCriterion: (path: NodePath) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [picker, setPicker] = useState<Picker | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const root = definition.root;
  const actions: Actions = {
    root,
    names,
    change: (nextRoot) => onChange({ ...definition, root: nextRoot }),
    addCriterion: (parent) => setPicker({ kind: "criterion", parent }),
    addSavedFilter: (parent) => setPicker({ kind: "savedFilter", parent }),
    editCriterion: onEditCriterion,
    requestMove: (from) => setPicker({ kind: "move", from }),
  };

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over) return;
    const from = pathFromKey(String(event.active.id).replace("node:", ""));
    const target = pathFromKey(String(event.over.id).replace("group:", ""));
    const moved = moveNode(root, from, target);
    if (moved) actions.change(moved);
  }

  const movingNode = picker?.kind === "move" ? nodeAt(root, picker.from) : undefined;
  const alreadyInCurrentGroup = (from: NodePath, target: NodePath) =>
    from.length - 1 === target.length &&
    target.every((index, position) => index === from[position]);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-none md:data-[side=right]:w-[36rem]"
      >
        <SheetHeader className="pb-0">
          <div className="flex items-center gap-2 pr-8">
            <SheetTitle className="mr-auto">Filter</SheetTitle>
            <SavedFilterMenu
              definition={definition}
              loadedFilter={loadedFilter}
              savedFilters={savedFilters}
              isLoadingSavedFilters={isLoadingSavedFilters}
              onLoad={onLoadSavedFilter}
              onUnload={onUnloadSavedFilter}
              onError={setErrorMessage}
            />
          </div>
          <SheetDescription className="sr-only">
            Build the filter from criteria, groups and saved filters.
          </SheetDescription>
          {loadedFilter && (
            <p className="text-sm">
              Saved filter: <span className="font-medium">{loadedFilter.name}</span>
              {isChanged && <span className="text-muted-foreground"> · changed</span>}
            </p>
          )}
          <p data-testid="filter-summary" className="text-sm break-words text-muted-foreground">
            {summarizeFilter(root, names)}
          </p>
          <p className="text-sm font-medium" aria-live="polite">
            {count.text}
          </p>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-2 pb-4 md:px-4">
          {errorMessage && (
            <p
              role="alert"
              className="mb-3 rounded-lg bg-destructive/10 p-2 text-sm text-destructive"
            >
              {errorMessage}
            </p>
          )}
          <DndContext
            sensors={sensors}
            collisionDetection={innermostGroup}
            onDragEnd={handleDragEnd}
          >
            <GroupBlock group={root} path={[]} label="Main group" actions={actions} />
          </DndContext>
        </div>

        <SheetFooter className="flex-row justify-between gap-2 border-t">
          <Button variant="outline" onClick={onClear}>
            Clear filter
          </Button>
          <Button onClick={onClose}>Done</Button>
        </SheetFooter>
      </SheetContent>

      {picker?.kind === "criterion" && (
        <CriterionPickerDialog
          onPick={(criterion) => {
            onAddCriterion(criterion, picker.parent);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker?.kind === "savedFilter" && (
        <SavedFilterPickerDialog
          title="Add a saved filter"
          description="The filter always uses the saved version."
          filters={savedFilters.filter((filter) => filter.id !== loadedFilter?.id)}
          isLoading={isLoadingSavedFilters}
          onPick={(filter) => {
            actions.change(
              addChild(root, picker.parent, {
                kind: "savedFilter",
                filterId: filter.id,
                not: false,
              }),
            );
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker?.kind === "move" && movingNode && (
        <MoveDialog
          root={root}
          from={picker.from}
          itemText={describeLeaf(movingNode, names) || "Group"}
          isTargetAllowed={(target) =>
            !alreadyInCurrentGroup(picker.from, target) &&
            moveNode(root, picker.from, target) !== null
          }
          onMove={(target) => {
            const moved = moveNode(root, picker.from, target);
            if (moved) actions.change(moved);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </Sheet>
  );
}

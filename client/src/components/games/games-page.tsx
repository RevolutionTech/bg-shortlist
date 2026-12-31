import type {
  CriterionName,
  CriterionNode,
  FilterDefinition,
} from "@bg-shortlist/server/filters/definition";
import { SORTS, type Sort } from "@bg-shortlist/server/games/sorts";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  DicesIcon,
  FilterIcon,
  LayoutGridIcon,
  ListIcon,
  PlusIcon,
  Rows3Icon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildChips, type Chip } from "@/filters/chips";
import type { NameLookup } from "@/filters/summary";
import {
  addChild,
  countLeaves,
  emptyFilter,
  isSameFilter,
  type NodePath,
  nodeAt,
  ROOT_PATH,
  removeNode,
  updateNode,
} from "@/filters/tree";
import { SORT_LABELS } from "@/games/game-display";
import { DEFAULT_DIRECTION, DEFAULT_SORT, type GamesSearchParams } from "@/games/search-params";
import { type GamesView, useViewPreference } from "@/games/use-view-preference";
import { ApiError } from "@/lib/api-error";
import {
  useChipSettings,
  useFilterOptions,
  useGameCount,
  useGameSearch,
  useSaveChipSettings,
  useSavedFilter,
  useSavedFilters,
} from "@/lib/queries";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { cn } from "@/lib/utils";
import { CriterionSheet } from "../filter/criterion-sheet";
import { EditChipsDialog } from "../filter/edit-chips-dialog";
import { FilterEditor } from "../filter/filter-editor";
import { CreateShortlistDialog } from "../shortlists/create-shortlist-dialog";
import { ChipRow } from "./chip-row";
import { GameList } from "./game-list";
import { RandomGameDialog } from "./random-game-dialog";

type CriterionTarget =
  | { mode: "add"; criterion: CriterionName; parent: NodePath }
  | { mode: "edit"; path: NodePath; node: CriterionNode };

const VIEW_CHOICES: { view: GamesView; label: string; icon: ReactNode }[] = [
  { view: "compact", label: "Compact view", icon: <ListIcon /> },
  { view: "expanded", label: "Expanded view", icon: <Rows3Icon /> },
  { view: "grid", label: "Grid view", icon: <LayoutGridIcon /> },
];

const SEARCH_DELAY_MILLISECONDS = 300;

function SearchBox({
  value,
  onChange,
}: {
  value: string;
  onChange: (text: string | undefined) => void;
}) {
  const [text, setText] = useState(value);
  const lastPushed = useRef(value);
  const debounced = useDebouncedValue(text, SEARCH_DELAY_MILLISECONDS);

  useEffect(() => {
    const trimmed = debounced.trim();
    if (trimmed === lastPushed.current) return;
    lastPushed.current = trimmed;
    onChange(trimmed === "" ? undefined : trimmed);
  }, [debounced, onChange]);

  // The address can change without typing, for example with the back button.
  useEffect(() => {
    if (value === lastPushed.current) return;
    lastPushed.current = value;
    setText(value);
  }, [value]);

  return (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
      <Input
        type="search"
        aria-label="Search games"
        placeholder="Search by name"
        className="h-10 pr-9 pl-8"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {text !== "" && (
        <button
          type="button"
          aria-label="Clear search"
          className="absolute top-1.5 right-1.5 inline-flex size-7 items-center justify-center rounded-md hover:bg-muted"
          onClick={() => {
            setText("");
            lastPushed.current = "";
            onChange(undefined);
          }}
        >
          <XIcon className="size-4" />
        </button>
      )}
    </div>
  );
}

export function GamesPage({
  params,
  onParamsChange,
}: {
  params: GamesSearchParams;
  onParamsChange: (changes: Partial<GamesSearchParams>) => void;
}) {
  const [view, setView] = useViewPreference();
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isEditingChips, setIsEditingChips] = useState(false);
  const [isCreatingShortlist, setIsCreatingShortlist] = useState(false);
  const [isPickingRandom, setIsPickingRandom] = useState(false);
  const [criterionTarget, setCriterionTarget] = useState<CriterionTarget | null>(null);

  const sort: Sort = params.sort ?? DEFAULT_SORT;
  const direction = params.dir ?? DEFAULT_DIRECTION;
  const definition: FilterDefinition = params.filter ?? emptyFilter();
  const searchText = params.q;
  const query = { filter: params.filter, search: searchText };

  const options = useFilterOptions();
  const savedFilters = useSavedFilters();
  const savedFilter = useSavedFilter(params.saved);
  const chipSettings = useChipSettings();
  const saveChipSettings = useSaveChipSettings();
  const count = useGameCount(query);
  const games = useGameSearch({ ...query, sort, direction });

  useEffect(() => {
    if (savedFilter.isError) onParamsChange({ saved: undefined });
  }, [savedFilter.isError, onParamsChange]);

  // A link such as the one from a shortlist gives only the id. The filter comes from the saved copy.
  const hasLinkOnlyId = params.saved !== undefined && params.filter === undefined;
  useEffect(() => {
    if (hasLinkOnlyId && savedFilter.data) {
      onParamsChange({ filter: savedFilter.data.definition });
    }
  }, [hasLinkOnlyId, savedFilter.data, onParamsChange]);

  const names: NameLookup = useMemo(
    () => ({
      publishers: new Map((options.data?.publishers ?? []).map((entry) => [entry.id, entry.name])),
      categories: new Map((options.data?.categories ?? []).map((entry) => [entry.id, entry.name])),
      mechanics: new Map((options.data?.mechanics ?? []).map((entry) => [entry.id, entry.name])),
      families: new Map((options.data?.families ?? []).map((entry) => [entry.id, entry.name])),
      collections: new Map(
        (options.data?.collections ?? []).map((entry) => [entry.id, entry.name]),
      ),
      savedFilters: new Map((savedFilters.data ?? []).map((entry) => [entry.id, entry.name])),
    }),
    [options.data, savedFilters.data],
  );

  const loadedFilter =
    params.saved && savedFilter.data
      ? { id: params.saved, name: savedFilter.data.name }
      : undefined;
  const isChanged =
    savedFilter.data !== undefined && !isSameFilter(savedFilter.data.definition, definition);

  const chosenChips = (chipSettings.data ?? []) as CriterionName[];
  const chips = buildChips(definition.root, chosenChips);
  const leafCount = countLeaves(definition.root);
  const hasFilter = leafCount > 0 || params.saved !== undefined;

  function changeDefinition(next: FilterDefinition) {
    const isEmpty = next.root.children.length === 0 && !params.saved;
    onParamsChange({ filter: isEmpty ? undefined : next });
  }

  function handleChipOpen(chip: Chip) {
    setCriterionTarget(
      chip.kind === "empty"
        ? { mode: "add", criterion: chip.criterion, parent: ROOT_PATH }
        : { mode: "edit", path: chip.path, node: chip.node },
    );
  }

  function handleConfirmCriterion(node: CriterionNode) {
    if (!criterionTarget) return;
    const nextRoot =
      criterionTarget.mode === "add"
        ? addChild(definition.root, criterionTarget.parent, node)
        : updateNode(definition.root, criterionTarget.path, node);
    changeDefinition({ ...definition, root: nextRoot });
    setCriterionTarget(null);
  }

  const otherFilter: FilterDefinition | undefined =
    criterionTarget?.mode === "edit"
      ? { ...definition, root: removeNode(definition.root, criterionTarget.path) }
      : definition;

  const countText =
    count.data === undefined
      ? count.isError
        ? "— games"
        : "Counting…"
      : `${count.data} ${count.data === 1 ? "game" : "games"}`;

  const loadedGames = games.data?.pages.flatMap((page) => page.games) ?? [];

  async function saveChips(criteria: CriterionName[]) {
    try {
      await saveChipSettings.mutateAsync(criteria);
      setIsEditingChips(false);
      return null;
    } catch (error) {
      return error instanceof ApiError
        ? "Could not save the chips."
        : "Could not save the chips. Try again.";
    }
  }

  return (
    <>
      <SearchBox value={searchText ?? ""} onChange={(text) => onParamsChange({ q: text })} />

      <ChipRow
        chips={chips}
        names={names}
        onOpen={handleChipOpen}
        onClear={(chip) =>
          changeDefinition({ ...definition, root: removeNode(definition.root, chip.path) })
        }
        onEditChips={() => setIsEditingChips(true)}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => setIsEditorOpen(true)}>
          <FilterIcon /> Filter
          {leafCount > 0 && (
            <Badge aria-label={`${leafCount} criteria`} className="ml-1">
              {leafCount}
            </Badge>
          )}
        </Button>
        {hasFilter && (
          <Button
            variant="ghost"
            onClick={() => onParamsChange({ filter: undefined, saved: undefined })}
          >
            Clear filter
          </Button>
        )}
        {loadedFilter && (
          <p className="min-w-0 text-sm break-words">
            Saved filter: <span className="font-medium">{loadedFilter.name}</span>
            {isChanged && <span className="text-muted-foreground"> · changed</span>}
          </p>
        )}
        <Button
          variant="outline"
          className="ml-auto"
          disabled={!count.data}
          onClick={() => setIsPickingRandom(true)}
        >
          <DicesIcon /> Random game
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p
          role="status"
          aria-label="Number of games"
          aria-busy={count.isPlaceholderData}
          className={cn("mr-auto text-sm font-medium", count.isPlaceholderData && "opacity-60")}
        >
          {countText}
        </p>
        <Button size="sm" onClick={() => setIsCreatingShortlist(true)}>
          <PlusIcon /> Create shortlist
        </Button>
        <label className="sr-only" htmlFor="sort-by">
          Sort by
        </label>
        <select
          id="sort-by"
          value={sort}
          onChange={(event) =>
            onParamsChange({
              sort: event.target.value === DEFAULT_SORT ? undefined : (event.target.value as Sort),
            })
          }
          className="h-8 rounded-lg border border-input bg-transparent px-2 text-base md:text-sm"
        >
          {SORTS.map((value) => (
            <option key={value} value={value}>
              {SORT_LABELS[value]}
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
          onClick={() => onParamsChange({ dir: direction === "asc" ? "desc" : undefined })}
        >
          {direction === "asc" ? <ArrowUpIcon /> : <ArrowDownIcon />}
        </Button>
        <fieldset aria-label="View" className="flex min-w-0 gap-1">
          {VIEW_CHOICES.map((choice) => (
            <Button
              key={choice.view}
              variant={view === choice.view ? "default" : "outline"}
              size="icon"
              aria-label={choice.label}
              aria-pressed={view === choice.view}
              onClick={() => setView(choice.view)}
            >
              {choice.icon}
            </Button>
          ))}
        </fieldset>
      </div>

      <section aria-label="Results" className={cn(games.isPlaceholderData && "opacity-60")}>
        {games.isPending && (
          <p className="py-6 text-center text-muted-foreground">Loading games…</p>
        )}
        {games.isError && (
          <div role="alert" className="flex flex-col items-center gap-2 py-6 text-center">
            <p className="text-destructive">Could not load the games.</p>
            <Button variant="outline" onClick={() => games.refetch()}>
              Retry
            </Button>
          </div>
        )}
        {games.data && loadedGames.length === 0 && (
          <p className="py-6 text-center text-muted-foreground">
            No games match. Change the search or clear the filter.
          </p>
        )}
        {loadedGames.length > 0 && <GameList games={loadedGames} view={view} sort={sort} />}
        {games.hasNextPage && (
          <div className="flex justify-center py-4">
            <Button
              variant="outline"
              disabled={games.isFetchingNextPage}
              onClick={() => games.fetchNextPage()}
            >
              {games.isFetchingNextPage ? "Loading…" : "Load more"}
            </Button>
          </div>
        )}
      </section>

      {isEditorOpen && (
        <FilterEditor
          definition={definition}
          onChange={changeDefinition}
          names={names}
          count={{ text: countText }}
          loadedFilter={loadedFilter}
          isChanged={isChanged}
          savedFilters={savedFilters.data ?? []}
          isLoadingSavedFilters={savedFilters.isPending}
          onLoadSavedFilter={(filter) =>
            onParamsChange({ filter: filter.definition, saved: filter.id })
          }
          onUnloadSavedFilter={() => onParamsChange({ saved: undefined })}
          onAddCriterion={(criterion, parent) =>
            setCriterionTarget({ mode: "add", criterion, parent })
          }
          onEditCriterion={(path) => {
            const node = nodeAt(definition.root, path);
            if (node?.kind === "criterion") setCriterionTarget({ mode: "edit", path, node });
          }}
          onClear={() => onParamsChange({ filter: undefined, saved: undefined })}
          onClose={() => setIsEditorOpen(false)}
        />
      )}

      {criterionTarget && (
        <CriterionSheet
          key={
            criterionTarget.mode === "add"
              ? `add-${criterionTarget.criterion}`
              : `edit-${criterionTarget.path.join(".")}`
          }
          criterion={
            criterionTarget.mode === "add"
              ? criterionTarget.criterion
              : criterionTarget.node.criterion
          }
          initial={criterionTarget.mode === "edit" ? criterionTarget.node : undefined}
          otherFilter={otherFilter}
          searchText={searchText}
          onConfirm={handleConfirmCriterion}
          onCancel={() => setCriterionTarget(null)}
        />
      )}

      {isCreatingShortlist && (
        <CreateShortlistDialog
          source={
            params.saved && savedFilter.data && !isChanged
              ? { kind: "saved", id: params.saved, name: savedFilter.data.name }
              : {
                  kind: "filter",
                  changedFrom: isChanged && loadedFilter ? loadedFilter.name : null,
                }
          }
          filter={params.filter}
          hasSearchText={searchText !== undefined}
          onClose={() => setIsCreatingShortlist(false)}
        />
      )}

      {isPickingRandom && (
        <RandomGameDialog query={query} onClose={() => setIsPickingRandom(false)} />
      )}

      {isEditingChips && (
        <EditChipsDialog
          chosen={chosenChips}
          onSave={saveChips}
          onClose={() => setIsEditingChips(false)}
        />
      )}
    </>
  );
}

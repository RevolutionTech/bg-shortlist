import type { FilterDefinition } from "@bg-shortlist/server/filters/definition";
import { useQueryClient } from "@tanstack/react-query";
import { BookmarkIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { readSuccess } from "@/lib/api-error";
import { type SavedFilter, type SavedFilterSummary, useApi, useSetFavourite } from "@/lib/queries";
import { SavedFilterPickerDialog } from "./pick-dialogs";
import { DeleteDialog, describeSaveError, NameDialog } from "./saved-filter-dialogs";

type Dialog = "open" | "save-as" | "rename" | "delete" | null;

export function SavedFilterMenu({
  definition,
  loadedFilter,
  savedFilters,
  isLoadingSavedFilters,
  onLoad,
  onUnload,
  onError,
}: {
  definition: FilterDefinition;
  /** The saved filter that is open in the editor. */
  loadedFilter: { id: string; name: string } | undefined;
  savedFilters: SavedFilterSummary[];
  isLoadingSavedFilters: boolean;
  /** Called with a saved filter whose copy the editor must now show. */
  onLoad: (filter: SavedFilter) => void;
  /** Called when the loaded saved filter is deleted. The tree stays as it is. */
  onUnload: () => void;
  onError: (message: string | null) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);
  const setFavourite = useSetFavourite();

  const nameOf = (id: string) =>
    savedFilters.find((filter) => filter.id === id)?.name ?? loadedFilter?.name ?? "this filter";

  function rememberSaved(filter: SavedFilter) {
    queryClient.setQueryData(["saved-filter", filter.id], filter);
    return queryClient.invalidateQueries({ queryKey: ["saved-filters"] });
  }

  async function openFilter(summary: SavedFilterSummary) {
    setDialog(null);
    onError(null);
    try {
      const filter = await readSuccess<SavedFilter>(
        await api.api.filters[":id"].$get({ param: { id: summary.id } }),
      );
      queryClient.setQueryData(["saved-filter", filter.id], filter);
      onLoad(filter);
    } catch {
      onError(`Could not open “${summary.name}”.`);
    }
  }

  async function save() {
    if (!loadedFilter) {
      setDialog("save-as");
      return;
    }
    onError(null);
    try {
      const filter = await readSuccess<SavedFilter>(
        await api.api.filters[":id"].$patch({
          param: { id: loadedFilter.id },
          json: { definition },
        }),
      );
      await rememberSaved(filter);
    } catch (error) {
      onError(describeSaveError(error, nameOf));
    }
  }

  async function saveAs(name: string) {
    try {
      const filter = await readSuccess<SavedFilter>(
        await api.api.filters.$post({ json: { name, definition } }),
      );
      await rememberSaved(filter);
      onLoad(filter);
      setDialog(null);
      return null;
    } catch (error) {
      // The new filter has no id yet, so a loop shows the name that the person typed.
      return describeSaveError(error, (id) => (id === loadedFilter?.id ? nameOf(id) : name));
    }
  }

  async function rename(name: string) {
    if (!loadedFilter) return null;
    try {
      const filter = await readSuccess<SavedFilter>(
        await api.api.filters[":id"].$patch({ param: { id: loadedFilter.id }, json: { name } }),
      );
      await rememberSaved(filter);
      setDialog(null);
      return null;
    } catch (error) {
      return describeSaveError(error, nameOf);
    }
  }

  async function duplicate() {
    if (!loadedFilter) return;
    onError(null);
    try {
      const filter = await readSuccess<SavedFilter>(
        await api.api.filters[":id"].duplicate.$post({ param: { id: loadedFilter.id } }),
      );
      await rememberSaved(filter);
      onLoad(filter);
    } catch (error) {
      onError(describeSaveError(error, nameOf));
    }
  }

  async function remove() {
    if (!loadedFilter) return null;
    const response = await api.api.filters[":id"].$delete({ param: { id: loadedFilter.id } });
    const status: number = response.status;
    if (status === 409) return "This filter is now in use. It was not deleted.";
    if (status !== 204 && status !== 404) return "Could not delete the filter. Try again.";
    await queryClient.invalidateQueries({ queryKey: ["saved-filters"] });
    queryClient.removeQueries({ queryKey: ["saved-filter", loadedFilter.id] });
    setDialog(null);
    onUnload();
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            <BookmarkIcon /> Saved filters
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog("open")}>Open saved filter…</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={save}>Save</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("save-as")}>Save as…</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!loadedFilter} onSelect={() => setDialog("rename")}>
            Rename…
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!loadedFilter} onSelect={duplicate}>
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!loadedFilter} onSelect={() => setDialog("delete")}>
            Delete…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {dialog === "open" && (
        <SavedFilterPickerDialog
          title="Open a saved filter"
          description="The editor shows a copy. Save writes it back."
          filters={savedFilters}
          isLoading={isLoadingSavedFilters}
          onPick={openFilter}
          onToggleFavourite={(filter) =>
            setFavourite.mutate({ id: filter.id, favourite: !filter.isFavourite })
          }
          favouriteFailed={setFavourite.isError}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "save-as" && (
        <NameDialog
          title="Save as"
          description="Save this filter under a new name."
          confirmLabel="Save"
          initialName=""
          onSubmit={saveAs}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "rename" && loadedFilter && (
        <NameDialog
          title="Rename saved filter"
          description="Other filters that use it keep working."
          confirmLabel="Rename"
          initialName={loadedFilter.name}
          onSubmit={rename}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "delete" && loadedFilter && (
        <DeleteDialog filter={loadedFilter} onDelete={remove} onClose={() => setDialog(null)} />
      )}
    </>
  );
}

import type { FilterDefinition, FilterNode } from "@bg-shortlist/server/filters/definition";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type FakeServerOptions, makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const WEEKEND_ID = "00000000-0000-4000-8000-0000000000a1";
const PARTY_ID = "00000000-0000-4000-8000-0000000000a2";

const owned: FilterNode = {
  kind: "criterion",
  not: false,
  criterion: "collectionStatus",
  match: { type: "isOneOf", values: ["own"] },
};
const bestAtFour: FilterNode = {
  kind: "criterion",
  not: false,
  criterion: "bestPlayerCount",
  players: 4,
  insufficientData: "exclude",
};
const filterOf = (...children: FilterNode[]): FilterDefinition => ({
  version: 1,
  root: { kind: "group", operator: "and", not: false, children },
});

const weekend = { id: WEEKEND_ID, name: "Weekend", definition: filterOf(owned) };
const party = { id: PARTY_ID, name: "Party games", definition: filterOf(bestAtFour) };

function startServer(settings: FakeServerOptions = {}) {
  return startFakeServer({
    games: [makeGame(1, "Catan")],
    savedFilters: [weekend, party],
    ...settings,
  });
}

async function openEditor(url = "/") {
  const router = renderApp(url, fakeAuth({ accessToken: "valid-token" }));
  await userEvent.click(await screen.findByRole("button", { name: /^Filter/ }));
  const editor = await screen.findByRole("dialog", { name: "Filter" });
  return Object.assign(editor, { router });
}

async function chooseFromMenu(editor: HTMLElement, item: string | RegExp) {
  await userEvent.click(within(editor).getByRole("button", { name: "Saved filters" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}

async function openSavedFilter(editor: HTMLElement, name: string) {
  await chooseFromMenu(editor, "Open saved filter…");
  await userEvent.click(await screen.findByRole("button", { name }));
}

describe("opening a saved filter", () => {
  it("loads a copy into the editor and shows its name", async () => {
    startServer();
    const editor = await openEditor();

    await openSavedFilter(editor, "Weekend");

    expect(await within(editor).findByText("Weekend")).toBeInTheDocument();
    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent("Owned");
    expect(within(editor).queryByText(/changed/)).not.toBeInTheDocument();
  });

  it("keeps the saved filter and its tree in the address", async () => {
    startServer();
    const editor = await openEditor();

    await openSavedFilter(editor, "Weekend");

    await waitFor(() =>
      expect(editor.router.state.location.search).toMatchObject({
        saved: WEEKEND_ID,
        filter: weekend.definition,
      }),
    );
  });

  it("says when the copy differs from the saved filter", async () => {
    startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");

    await userEvent.click(within(editor).getByRole("button", { name: "NOT for Owned" }));

    expect(await within(editor).findByText(/· changed/)).toBeInTheDocument();
  });

  it("writes the copy back with Save, and then it is no longer changed", async () => {
    const server = startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");
    await userEvent.click(within(editor).getByRole("button", { name: "NOT for Owned" }));
    await within(editor).findByText(/· changed/);

    await chooseFromMenu(editor, "Save");

    await waitFor(() =>
      expect(server.requestsTo("PATCH", `/api/filters/${WEEKEND_ID}`)).toHaveLength(1),
    );
    expect(server.requestsTo("PATCH", `/api/filters/${WEEKEND_ID}`)[0]?.json).toEqual({
      definition: filterOf({ ...owned, not: true } as FilterNode),
    });
    await waitFor(() => expect(within(editor).queryByText(/· changed/)).not.toBeInTheDocument());
  });
});

describe("saving as a new filter", () => {
  it("creates the filter with the name and the tree, and shows it as the loaded filter", async () => {
    const server = startServer();
    const editor = await openEditor(
      `/?filter=${encodeURIComponent(JSON.stringify(filterOf(owned, bestAtFour)))}`,
    );

    await chooseFromMenu(editor, "Save as…");
    await userEvent.type(await screen.findByLabelText("Name"), "Game night");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(server.requestsTo("POST", "/api/filters")).toHaveLength(1));
    expect(server.requestsTo("POST", "/api/filters")[0]?.json).toEqual({
      name: "Game night",
      definition: filterOf(owned, bestAtFour),
    });
    expect(await within(editor).findByText("Game night")).toBeInTheDocument();
  });

  it("asks for a name when Save is chosen and no saved filter is open", async () => {
    startServer();
    const editor = await openEditor(
      `/?filter=${encodeURIComponent(JSON.stringify(filterOf(owned)))}`,
    );

    await chooseFromMenu(editor, "Save");

    expect(await screen.findByRole("dialog", { name: "Save as" })).toBeInTheDocument();
  });

  it("tells the organizer when the name is taken, and keeps the dialog open", async () => {
    startServer();
    const editor = await openEditor(
      `/?filter=${encodeURIComponent(JSON.stringify(filterOf(owned)))}`,
    );

    await chooseFromMenu(editor, "Save as…");
    await userEvent.type(await screen.findByLabelText("Name"), "weekend");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A saved filter with this name exists.",
    );
    expect(screen.getByRole("dialog", { name: "Save as" })).toBeInTheDocument();
  });

  it("does not save without a name", async () => {
    startServer();
    const editor = await openEditor();
    await chooseFromMenu(editor, "Save as…");

    await screen.findByLabelText("Name");

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

describe("renaming and duplicating", () => {
  it("renames the loaded filter", async () => {
    const server = startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");

    await chooseFromMenu(editor, "Rename…");
    const nameField = await screen.findByLabelText("Name");
    await userEvent.clear(nameField);
    await userEvent.type(nameField, "Saturday");
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));

    await waitFor(() =>
      expect(server.requestsTo("PATCH", `/api/filters/${WEEKEND_ID}`)[0]?.json).toEqual({
        name: "Saturday",
      }),
    );
    expect(await within(editor).findByText("Saturday")).toBeInTheDocument();
  });

  it("shows the name-taken message when the new name belongs to another filter", async () => {
    startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");

    await chooseFromMenu(editor, "Rename…");
    const nameField = await screen.findByLabelText("Name");
    await userEvent.clear(nameField);
    await userEvent.type(nameField, "Party games");
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A saved filter with this name exists.",
    );
  });

  it("duplicates the loaded filter and opens the copy", async () => {
    startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");

    await chooseFromMenu(editor, "Duplicate");

    expect(await within(editor).findByText("Weekend (copy)")).toBeInTheDocument();
  });

  it("cannot rename, duplicate or delete when no saved filter is open", async () => {
    startServer();
    const editor = await openEditor();

    await userEvent.click(within(editor).getByRole("button", { name: "Saved filters" }));

    expect(await screen.findByRole("menuitem", { name: "Rename…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("menuitem", { name: "Duplicate" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("menuitem", { name: "Delete…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});

describe("deleting a saved filter", () => {
  it("does not offer Delete while another filter uses it, and lists the filters and shortlists", async () => {
    startServer({
      usages: {
        [WEEKEND_ID]: {
          filters: [{ id: PARTY_ID, name: "Party games" }],
          shortlists: [{ id: "s1", name: "Friday night", phase: "open" }],
        },
      },
    });
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");

    await chooseFromMenu(editor, "Delete…");

    const dialog = await screen.findByRole("dialog", { name: /Delete “Weekend”\?/ });
    expect(await within(dialog).findByText("Used by these saved filters")).toBeInTheDocument();
    expect(within(dialog).getByText("Party games")).toBeInTheDocument();
    expect(within(dialog).getByText("Friday night (open)")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Delete filter" })).not.toBeInTheDocument();
  });

  it("asks to confirm, deletes an unused filter, and closes the saved filter in the editor", async () => {
    const server = startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");

    await chooseFromMenu(editor, "Delete…");
    const dialog = await screen.findByRole("dialog", { name: /Delete “Weekend”\?/ });
    expect(await within(dialog).findByText("This cannot be undone.")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete filter" }));

    await waitFor(() =>
      expect(server.requestsTo("DELETE", `/api/filters/${WEEKEND_ID}`)).toHaveLength(1),
    );
    await waitFor(() => expect(within(editor).queryByText("Weekend")).not.toBeInTheDocument());
    expect(server.savedFilters.map((filter) => filter.name)).toEqual(["Party games"]);
  });

  it("explains that the filter is in use when the server refuses at the last moment", async () => {
    const server = startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");
    await chooseFromMenu(editor, "Delete…");
    const dialog = await screen.findByRole("dialog", { name: /Delete “Weekend”\?/ });
    await within(dialog).findByText("This cannot be undone.");
    server.failNext("DELETE", /\/api\/filters\//, 409, {
      error: "filter_in_use",
      usages: { filters: [], shortlists: [] },
    });

    await userEvent.click(within(dialog).getByRole("button", { name: "Delete filter" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("now in use");
  });
});

describe("references", () => {
  it("does not offer the open saved filter as a saved filter to add", async () => {
    startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");

    await userEvent.click(within(editor).getByRole("button", { name: "Add to Main group" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Add saved filter" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a saved filter" });

    expect(within(dialog).getByRole("button", { name: "Party games" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Weekend" })).not.toBeInTheDocument();
  });

  it("shows the names of the filters in a loop when the server refuses a save", async () => {
    const server = startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");
    await userEvent.click(within(editor).getByRole("button", { name: "Add to Main group" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Add saved filter" }));
    await userEvent.click(await screen.findByRole("button", { name: "Party games" }));
    server.failNext("PATCH", /\/api\/filters\//, 409, {
      error: "reference_cycle",
      path: [WEEKEND_ID, PARTY_ID, WEEKEND_ID],
    });

    await chooseFromMenu(editor, "Save");

    expect(await within(editor).findByRole("alert")).toHaveTextContent(
      "Weekend → Party games → Weekend",
    );
  });

  it("tells the organizer when a saved filter in the tree no longer exists", async () => {
    const server = startServer();
    const editor = await openEditor();
    await openSavedFilter(editor, "Weekend");
    await within(editor).findByText("Weekend");
    server.failNext("PATCH", /\/api\/filters\//, 400, {
      error: "unknown_filter",
      filterIds: [PARTY_ID],
    });

    await chooseFromMenu(editor, "Save");

    expect(await within(editor).findByRole("alert")).toHaveTextContent("does not exist any more");
  });
});

describe("favourite saved filters", () => {
  async function openPicker(editor: HTMLElement) {
    await chooseFromMenu(editor, "Open saved filter…");
    return screen.findByRole("dialog", { name: "Open a saved filter" });
  }
  const rowNames = (dialog: HTMLElement) =>
    within(dialog)
      .getAllByRole("listitem")
      .map((row) => row.textContent);

  it("lists favourites first", async () => {
    startServer({ savedFilters: [weekend, { ...party, isFavourite: true }] });
    const editor = await openEditor();

    const dialog = await openPicker(editor);

    await within(dialog).findByText("Party games");
    expect(rowNames(dialog)).toEqual(["Party games", "Weekend"]);
    const partyRow = within(dialog).getByText("Party games").closest("li") as HTMLElement;
    expect(
      within(partyRow).getByRole("button", { name: "Remove Party games from favourites" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("stars a filter, moves it to the top and tells the server", async () => {
    const server = startServer();
    const editor = await openEditor();
    const dialog = await openPicker(editor);
    const partyRow = (await within(dialog).findByText("Party games")).closest("li") as HTMLElement;

    await userEvent.click(
      within(partyRow).getByRole("button", { name: "Add Party games to favourites" }),
    );

    await waitFor(() => expect(rowNames(dialog)).toEqual(["Party games", "Weekend"]));
    expect(server.requestsTo("PUT", `/api/filters/${PARTY_ID}/favourite`)[0]?.json).toEqual({
      favourite: true,
    });
    expect(
      within(partyRow).getByRole("button", { name: "Remove Party games from favourites" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("clears a star and puts the filter back in the order of names", async () => {
    startServer({ savedFilters: [weekend, { ...party, isFavourite: true }] });
    const editor = await openEditor();
    const dialog = await openPicker(editor);
    const partyRow = (await within(dialog).findByText("Party games")).closest("li") as HTMLElement;

    await userEvent.click(
      within(partyRow).getByRole("button", { name: "Remove Party games from favourites" }),
    );

    await waitFor(() => expect(rowNames(dialog)).toEqual(["Party games", "Weekend"]));
    expect(
      within(partyRow).getByRole("button", { name: "Add Party games to favourites" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("goes back to the old star and says so when the server refuses", async () => {
    const server = startServer();
    const editor = await openEditor();
    const dialog = await openPicker(editor);
    const partyRow = (await within(dialog).findByText("Party games")).closest("li") as HTMLElement;
    server.failNext("PUT", /\/favourite$/, 500, { error: "server_error" });

    await userEvent.click(
      within(partyRow).getByRole("button", { name: "Add Party games to favourites" }),
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Could not change the favourite",
    );
    await waitFor(() =>
      expect(
        within(partyRow).getByRole("button", { name: "Add Party games to favourites" }),
      ).toHaveAttribute("aria-pressed", "false"),
    );
    expect(rowNames(dialog)).toEqual(["Party games", "Weekend"]);
  });

  it("shows no star button in the picker that adds a saved filter to a filter", async () => {
    startServer({ savedFilters: [weekend, { ...party, isFavourite: true }] });
    const editor = await openEditor();

    await userEvent.click(within(editor).getByRole("button", { name: "Add to Main group" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Add saved filter" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a saved filter" });

    await within(dialog).findByText("Party games");
    expect(rowNames(dialog)).toEqual(["Party games", "Weekend"]);
    expect(within(dialog).queryByRole("button", { name: /favourites/ })).not.toBeInTheDocument();
  });
});

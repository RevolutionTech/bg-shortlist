import type { FilterDefinition, FilterNode } from "@bg-shortlist/server/filters/definition";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const PARTY_ID = "00000000-0000-4000-8000-0000000000aa";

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
const recommendedAtFour: FilterNode = {
  kind: "criterion",
  not: false,
  criterion: "recommendedPlayerCount",
  players: 4,
  insufficientData: "exclude",
};
const playedAtAll: FilterNode = {
  kind: "criterion",
  not: false,
  criterion: "playCount",
  match: { type: "played" },
};
const baseGames: FilterNode = {
  kind: "criterion",
  not: false,
  criterion: "gameType",
  match: { type: "isOneOf", values: ["base_game"] },
};
const notParty: FilterNode = { kind: "savedFilter", filterId: PARTY_ID, not: true };

const group = (operator: "and" | "or", children: FilterNode[]): FilterNode => ({
  kind: "group",
  operator,
  not: false,
  children,
});
const filterOf = (...children: FilterNode[]): FilterDefinition => ({
  version: 1,
  root: { kind: "group", operator: "and", not: false, children },
});

async function openEditor(
  definition: FilterDefinition,
  server = startFakeServer({
    games: [makeGame(1, "Catan")],
    countFor: () => 7,
    savedFilters: [{ id: PARTY_ID, name: "Party games", definition: filterOf(owned) }],
  }),
) {
  renderApp(
    `/?filter=${encodeURIComponent(JSON.stringify(definition))}`,
    fakeAuth({ accessToken: "valid-token" }),
  );
  await userEvent.click(await screen.findByRole("button", { name: /^Filter/ }));
  const editor = await screen.findByRole("dialog", { name: "Filter" });
  return { server, editor };
}

const nestedTree = filterOf(owned, group("or", [bestAtFour, recommendedAtFour]), notParty);

describe("the filter editor", () => {
  it("writes the whole filter as one line, with the names of saved filters", async () => {
    const { editor } = await openEditor(nestedTree);

    await waitFor(() =>
      expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
        'Owned AND NOT "Party games" AND (Recommended at 4 OR Best at 4)',
      ),
    );
  });

  it("shows the live count of games", async () => {
    const { editor } = await openEditor(nestedTree);

    expect(await within(editor).findByText("7 games")).toBeInTheDocument();
  });

  it("shows each group with its items", async () => {
    const { editor } = await openEditor(nestedTree);

    const inner = within(editor).getByRole("region", { name: "Group 1" });
    expect(within(inner).getByText("Best at 4")).toBeInTheDocument();
    expect(within(inner).getByText("Recommended at 4")).toBeInTheDocument();
    expect(within(inner).getByRole("button", { name: "OR in Group 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("lists criteria in the order of the criteria list, whatever order they are stored in", async () => {
    const { editor } = await openEditor(filterOf(playedAtAll, baseGames));

    const edits = within(editor).getAllByRole("button", { name: /^Edit / });
    expect(edits.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Edit Base game",
      "Edit Played",
    ]);
    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent("Base game AND Played");
  });

  it("edits and removes the node that is shown, not the node at the same position in storage", async () => {
    const { editor } = await openEditor(filterOf(playedAtAll, baseGames));

    await userEvent.click(within(editor).getByRole("button", { name: "Remove Base game" }));

    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(/^Played$/);

    await userEvent.click(within(editor).getByRole("button", { name: "Edit Played" }));
    expect(await screen.findByRole("dialog", { name: "Edit: Play count" })).toBeInTheDocument();
  });

  it("offers to add a criterion, a saved filter and a group, in that order", async () => {
    const { editor } = await openEditor(filterOf(owned));

    await userEvent.click(within(editor).getByRole("button", { name: "Add to Main group" }));

    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Add criterion",
      "Add saved filter",
      "Add group",
    ]);
  });

  it("changes OR to AND for one group", async () => {
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "AND in Group 1" }));

    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
      'Owned AND NOT "Party games" AND (Recommended at 4 AND Best at 4)',
    );
  });

  it("puts NOT on a group", async () => {
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "NOT for Group 1" }));

    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
      'Owned AND NOT "Party games" AND NOT (Recommended at 4 OR Best at 4)',
    );
    expect(within(editor).getByRole("button", { name: "NOT for Group 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("puts NOT on a criterion and takes it away again", async () => {
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "NOT for Owned" }));
    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(/^NOT Owned AND/);

    await userEvent.click(within(editor).getByRole("button", { name: "NOT for Owned" }));
    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(/^Owned AND/);
  });

  it("adds an empty group", async () => {
    const { editor } = await openEditor(filterOf(owned));

    await userEvent.click(within(editor).getByRole("button", { name: "Add to Main group" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Add group" }));

    const added = within(editor).getByRole("region", { name: "Group 1" });
    expect(within(added).getByText(/Empty/)).toBeInTheDocument();
  });

  it("removes a criterion", async () => {
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "Remove Owned" }));

    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
      'NOT "Party games" AND (Recommended at 4 OR Best at 4)',
    );
  });

  it("removes a group with the items in it", async () => {
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "Remove Group 1" }));

    expect(within(editor).queryByRole("region", { name: "Group 1" })).not.toBeInTheDocument();
    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
      'Owned AND NOT "Party games"',
    );
  });

  it("moves a criterion to another group with Move to…", async () => {
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "Move Best at 4" }));
    const dialog = await screen.findByRole("dialog", { name: "Move to…" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Main group" }));

    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
      'Owned AND Best at 4 AND NOT "Party games" AND Recommended at 4',
    );
  });

  it("does not offer a group, or a group inside it, as the place to move a group", async () => {
    const { editor } = await openEditor(filterOf(group("and", [group("and", [owned])])));

    await userEvent.click(within(editor).getByRole("button", { name: "Move Group 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Move to…" });

    expect(within(dialog).getByRole("button", { name: "Group 1" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Group 1.1" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: /Main group/ })).toBeDisabled();
  });

  it("does not offer Add group in a group at the deepest level", async () => {
    let deepest: FilterNode = group("and", []);
    for (let level = 0; level < 6; level += 1) deepest = group("and", [deepest]);
    const { editor } = await openEditor(filterOf(deepest));

    await userEvent.click(
      within(editor).getByRole("button", { name: "Add to Group 1.1.1.1.1.1.1" }),
    );

    expect(await screen.findByRole("menuitem", { name: "Add group" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("opens the sheet of a criterion with its values, and changes it", async () => {
    const { editor } = await openEditor(filterOf(owned));

    await userEvent.click(within(editor).getByRole("button", { name: "Edit Owned" }));
    const sheet = await screen.findByRole("dialog", { name: "Edit: Collection status" });
    await userEvent.click(within(sheet).getByRole("checkbox", { name: "Wishlist" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Confirm" }));

    await waitFor(() =>
      expect(within(editor).getByTestId("filter-summary")).toHaveTextContent("Owned or Wishlist"),
    );
  });

  it("adds a saved filter from the list", async () => {
    const { editor } = await openEditor(filterOf(owned));

    await userEvent.click(within(editor).getByRole("button", { name: "Add to Main group" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Add saved filter" }));
    await userEvent.click(await screen.findByRole("button", { name: "Party games" }));

    await waitFor(() =>
      expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
        'Owned AND "Party games"',
      ),
    );
  });

  it("clears the filter from the editor", async () => {
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "Clear filter" }));

    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
      "No filter. All games match.",
    );
  });
});

function stubPhone() {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

describe("the filter editor on a phone", () => {
  it("opens the sheet of a criterion when its label is tapped", async () => {
    stubPhone();
    const { editor } = await openEditor(filterOf(owned));

    await userEvent.click(within(editor).getByRole("button", { name: "Edit Owned" }));

    expect(await screen.findByRole("dialog", { name: "Edit: Collection status" })).toBeVisible();
  });

  it("edits a criterion from the menu of its row", async () => {
    stubPhone();
    const { editor } = await openEditor(filterOf(owned));

    await userEvent.click(within(editor).getByRole("button", { name: "More actions for Owned" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));

    expect(await screen.findByRole("dialog", { name: "Edit: Collection status" })).toBeVisible();
  });

  it("moves a criterion from the menu of its row", async () => {
    stubPhone();
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(
      within(editor).getByRole("button", { name: "More actions for Best at 4" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Move to…" }));
    const dialog = await screen.findByRole("dialog", { name: "Move to…" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Main group" }));

    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
      'Owned AND Best at 4 AND NOT "Party games" AND Recommended at 4',
    );
  });

  it("removes a criterion from the menu of its row", async () => {
    stubPhone();
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "More actions for Owned" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Remove" }));

    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
      'NOT "Party games" AND (Recommended at 4 OR Best at 4)',
    );
  });

  it("moves and removes a group from the menu of its header", async () => {
    stubPhone();
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "More actions for Group 1" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Remove group" }));

    expect(within(editor).queryByRole("region", { name: "Group 1" })).not.toBeInTheDocument();
  });

  it("adds, changes AND/OR and puts NOT with the buttons of the header", async () => {
    stubPhone();
    const { editor } = await openEditor(nestedTree);

    await userEvent.click(within(editor).getByRole("button", { name: "AND in Group 1" }));
    await userEvent.click(within(editor).getByRole("button", { name: "NOT for Group 1" }));
    await userEvent.click(within(editor).getByRole("button", { name: "NOT for Owned" }));
    await userEvent.click(within(editor).getByRole("button", { name: "Add to Group 1" }));

    expect(await screen.findByRole("menuitem", { name: "Add criterion" })).toBeVisible();
    expect(within(editor).getByTestId("filter-summary")).toHaveTextContent(
      'NOT Owned AND NOT "Party games" AND NOT (Recommended at 4 AND Best at 4)',
    );
  });
});

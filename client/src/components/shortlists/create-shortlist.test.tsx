import type { FilterDefinition } from "@bg-shortlist/server/filters/definition";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const signedIn = () => fakeAuth({ accessToken: "valid-token" });

const SAVED_ID = "00000000-0000-4000-8000-000000000001";
const expansions: FilterDefinition = {
  version: 1,
  root: {
    kind: "group",
    operator: "and",
    not: false,
    children: [
      {
        kind: "criterion",
        not: false,
        criterion: "gameType",
        match: { type: "isOneOf", values: ["expansion"] },
      },
    ],
  },
};
const baseGames: FilterDefinition = {
  version: 1,
  root: {
    kind: "group",
    operator: "and",
    not: false,
    children: [
      {
        kind: "criterion",
        not: false,
        criterion: "gameType",
        match: { type: "isOneOf", values: ["base_game"] },
      },
    ],
  },
};
const filterUrl = (definition: FilterDefinition, saved?: string) =>
  `/?filter=${encodeURIComponent(JSON.stringify(definition))}${saved ? `&saved=${saved}` : ""}`;

const catan = makeGame(13, "Catan");

async function openDialog() {
  await screen.findByText("Catan");
  await userEvent.click(screen.getByRole("button", { name: "Create shortlist" }));
  return screen.findByRole("dialog", { name: "Create shortlist" });
}

describe("creating a shortlist from the games page", () => {
  it("uses the saved filter when the loaded filter is unchanged", async () => {
    const server = startFakeServer({
      games: [catan],
      savedFilters: [{ id: SAVED_ID, name: "Expansions", definition: expansions }],
    });
    const router = renderApp(filterUrl(expansions, SAVED_ID), signedIn());
    const dialog = await openDialog();

    expect(within(dialog).getByText("Expansions")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Friday night");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create" }));

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/shortlists\//));
    const request = server.requestsTo("POST", "/api/shortlists")[0];
    expect(request?.json).toMatchObject({
      name: "Friday night",
      source: { savedFilterId: SAVED_ID },
    });
  });

  it("uses the current filter when no saved filter is loaded", async () => {
    const server = startFakeServer({ games: [catan] });
    renderApp(filterUrl(expansions), signedIn());
    const dialog = await openDialog();

    await userEvent.type(within(dialog).getByLabelText("Name"), "Friday night");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create" }));

    await waitFor(() => expect(server.requestsTo("POST", "/api/shortlists")).toHaveLength(1));
    expect(server.requestsTo("POST", "/api/shortlists")[0]?.json).toMatchObject({
      source: { filter: expansions },
    });
  });

  it("says that it uses the unsaved copy when the saved filter was changed", async () => {
    const server = startFakeServer({
      games: [catan],
      savedFilters: [{ id: SAVED_ID, name: "Expansions", definition: expansions }],
    });
    renderApp(filterUrl(baseGames, SAVED_ID), signedIn());
    const dialog = await openDialog();

    expect(within(dialog).getByText(/Uses the current unsaved filter/)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Friday night");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create" }));

    await waitFor(() => expect(server.requestsTo("POST", "/api/shortlists")).toHaveLength(1));
    expect(server.requestsTo("POST", "/api/shortlists")[0]?.json).toMatchObject({
      source: { filter: baseGames },
    });
  });

  it("starts and ends today, and shows how many games it will copy", async () => {
    startFakeServer({ games: [catan, makeGame(2, "Azul")] });
    renderApp("/", signedIn());
    const dialog = await openDialog();
    const today = new Date().toLocaleDateString("en-CA");

    expect(within(dialog).getByLabelText("Start date")).toHaveValue(today);
    expect(within(dialog).getByLabelText("End date")).toHaveValue(today);
    expect(await within(dialog).findByText("It will copy 2 games.")).toBeInTheDocument();
  });

  it("does not let the organizer create when the end date is before the start date", async () => {
    startFakeServer({ games: [catan] });
    renderApp("/", signedIn());
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Friday night");

    await userEvent.clear(within(dialog).getByLabelText("Start date"));
    await userEvent.type(within(dialog).getByLabelText("Start date"), "2999-05-03");
    await userEvent.clear(within(dialog).getByLabelText("End date"));
    await userEvent.type(within(dialog).getByLabelText("End date"), "2999-05-01");

    expect(within(dialog).getByText(/end date must not be before/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Create" })).toBeDisabled();
  });

  it("makes the name from the location and the dates when the organizer gives none", async () => {
    const server = startFakeServer({ games: [catan] });
    renderApp("/", signedIn());
    const dialog = await openDialog();
    await userEvent.clear(within(dialog).getByLabelText("Start date"));
    await userEvent.type(within(dialog).getByLabelText("Start date"), "2999-05-01");
    await userEvent.clear(within(dialog).getByLabelText("End date"));
    await userEvent.type(within(dialog).getByLabelText("End date"), "2999-05-02");
    expect(within(dialog).getByLabelText("Name")).toHaveAttribute(
      "placeholder",
      "May 1 – May 2, 2999",
    );

    await userEvent.type(within(dialog).getByLabelText("Location (optional)"), "The cafe");
    expect(within(dialog).getByLabelText("Name")).toHaveAttribute(
      "placeholder",
      "The cafe · May 1 – May 2, 2999",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Create" }));

    await waitFor(() => expect(server.requestsTo("POST", "/api/shortlists")).toHaveLength(1));
    expect(server.requestsTo("POST", "/api/shortlists")[0]?.json).toMatchObject({
      name: "The cafe · May 1 – May 2, 2999",
      location: "The cafe",
    });
  });

  it("says that the name search is not used, and does not count with it", async () => {
    const server = startFakeServer({ games: [catan] });
    renderApp("/?q=cat", signedIn());
    const dialog = await openDialog();

    expect(within(dialog).getByText("The name search is not used.")).toBeInTheDocument();
    await within(dialog).findByText("It will copy 1 game.");
    expect(server.requestsTo("POST", "/api/games/count").at(-1)?.json).not.toHaveProperty("search");
  });

  it("says nothing about the name search when there is none", async () => {
    startFakeServer({ games: [catan] });
    renderApp("/", signedIn());
    const dialog = await openDialog();

    expect(within(dialog).queryByText(/name search/)).not.toBeInTheDocument();
  });

  it("asks to narrow the filter when it matches more than 500 games", async () => {
    startFakeServer({ games: [catan], countFor: ({ search }) => (search ? 1 : 501) });
    renderApp("/", signedIn());
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Friday night");

    expect(
      await within(dialog).findByText(
        "Narrow the filter: it matches 501 games. A shortlist holds at most 500.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Create" })).toBeDisabled();
  });

  it("shows the refusal of the server when the filter matches too many games", async () => {
    const server = startFakeServer({ games: [catan] });
    server.failNext("POST", /\/api\/shortlists$/, 400, {
      error: "too_many_games",
      count: 700,
      limit: 500,
    });
    renderApp("/", signedIn());
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Friday night");

    await userEvent.click(within(dialog).getByRole("button", { name: "Create" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Narrow the filter: it matches 700 games. A shortlist holds at most 500.",
    );
  });
});

describe("opening a saved filter from a link", () => {
  it("loads the filter of the saved filter when the address has only its ID", async () => {
    const server = startFakeServer({
      games: [catan],
      savedFilters: [{ id: SAVED_ID, name: "Expansions", definition: expansions }],
    });
    renderApp(`/?saved=${SAVED_ID}`, signedIn());

    await waitFor(() =>
      expect(server.requestsTo("POST", "/api/games/search").at(-1)?.json).toMatchObject({
        filter: expansions,
      }),
    );
    expect(await screen.findByText("Expansions")).toBeInTheDocument();
    expect(screen.queryByText(/changed/)).not.toBeInTheDocument();
  });
});

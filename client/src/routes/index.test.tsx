import { focusManager } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
  focusManager.setFocused(undefined);
});

const signedIn = () => fakeAuth({ accessToken: "valid-token" });

const catan = makeGame(13, "Catan", {
  yearPublished: 1995,
  playCount: 12,
  lastPlayedOn: "2024-05-05",
});
const azul = makeGame(230802, "Azul", {
  yearPublished: 2017,
  playCount: 3,
  imageUrl: "https://example.test/azul.jpg",
});
const wingspan = makeGame(266192, "Wingspan", {
  yearPublished: 2019,
  minPlayers: 1,
  maxPlayers: 5,
  weight: null,
});

describe("the games page", () => {
  it("sends a visitor who is not signed in to the sign-in page", async () => {
    const router = renderApp("/", fakeAuth({ accessToken: null }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("lists the games and the count, and sends the organizer's token", async () => {
    const server = startFakeServer({ games: [catan, azul, wingspan] });
    renderApp("/", signedIn());

    expect(await screen.findByText("Catan")).toBeInTheDocument();
    expect(screen.getByText("Azul")).toBeInTheDocument();
    expect(await screen.findByText("3 games")).toBeInTheDocument();
    expect(server.requestsTo("POST", "/api/games/search")[0]?.headers.get("Authorization")).toBe(
      "Bearer valid-token",
    );
  });

  it("says when no game matches", async () => {
    startFakeServer({ games: [] });
    renderApp("/", signedIn());

    expect(await screen.findByText(/No games match/)).toBeInTheDocument();
    expect(await screen.findByText("0 games")).toBeInTheDocument();
  });

  it("shows an error with a Retry button, and loads the games after Retry", async () => {
    const server = startFakeServer({ games: [catan] });
    server.failNext("POST", /\/api\/games\/search$/, 500, { error: "boom" });
    renderApp("/", signedIn());

    expect(await screen.findByText("Could not load the games.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Catan")).toBeInTheDocument();
  });

  it("loads 50 games at a time and adds the next ones with Load more", async () => {
    const games = Array.from({ length: 60 }, (_, index) =>
      makeGame(index + 1, `Game ${String(index + 1).padStart(2, "0")}`),
    );
    startFakeServer({ games });
    renderApp("/", signedIn());

    expect(await screen.findByText("Game 01")).toBeInTheDocument();
    expect(screen.queryByText("Game 51")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(await screen.findByText("Game 60")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });
});

describe("sorting", () => {
  it("asks the server for the chosen sort, shows its value on each row, and keeps it in the address", async () => {
    const server = startFakeServer({ games: [catan, azul] });
    const router = renderApp("/", signedIn());
    await screen.findByText("Catan");

    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "Play count");

    expect(await screen.findByText("12 plays")).toBeInTheDocument();
    const lastSearch = server.requestsTo("POST", "/api/games/search").at(-1);
    expect(lastSearch?.json).toMatchObject({ sort: "playCount", direction: "asc" });
    expect(router.state.location.search).toMatchObject({ sort: "playCount" });
  });

  it("switches the direction", async () => {
    const server = startFakeServer({ games: [catan, azul] });
    renderApp("/", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: /Switch to descending/ }));

    await waitFor(() =>
      expect(server.requestsTo("POST", "/api/games/search").at(-1)?.json).toMatchObject({
        direction: "desc",
      }),
    );
    expect(screen.getByRole("button", { name: /Switch to ascending/ })).toBeInTheDocument();
  });

  it("shows a dash when a game has no value for the sort", async () => {
    startFakeServer({ games: [catan] });
    renderApp("/", signedIn());
    await screen.findByText("Catan");

    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "My rating");

    expect(await screen.findByText("—")).toBeInTheDocument();
  });
});

describe("views", () => {
  it("shows more detail for each game in the expanded view", async () => {
    startFakeServer({ games: [wingspan] });
    renderApp("/", signedIn());
    await screen.findByText("Wingspan");
    expect(screen.queryByText(/1–5 players/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Expanded view" }));

    expect(screen.getByText(/1–5 players · 30–60 min/)).toBeInTheDocument();
    expect(screen.getByText(/Weight — · Rating 7.5 · Rank #100/)).toBeInTheDocument();
  });

  it("shows pictures in the grid view, with a block for a game with no picture", async () => {
    startFakeServer({ games: [azul, catan] });
    renderApp("/", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "Grid view" }));

    const picture = screen.getByRole("img", { name: "Azul" });
    expect(picture).toHaveAttribute("src", "https://example.test/azul.jpg");
    expect(picture).toHaveAttribute("loading", "lazy");
    expect(screen.getByRole("img", { name: "No image for Catan" })).toBeInTheDocument();
  });

  it("remembers the view for the next visit", async () => {
    startFakeServer({ games: [catan] });
    renderApp("/", signedIn());
    await screen.findByText("Catan");
    await userEvent.click(screen.getByRole("button", { name: "Grid view" }));

    expect(window.localStorage.getItem("bg-shortlist.games-view")).toBe("grid");
    expect(screen.getByRole("button", { name: "Grid view" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

describe("search", () => {
  it("searches by name after the person stops typing, and keeps the text in the address", async () => {
    const server = startFakeServer({
      games: [catan, azul],
      gamesFor: (body) => (body.search === "siedler" ? [catan] : [catan, azul]),
      countFor: (body) => (body.search === "siedler" ? 1 : 2),
    });
    const router = renderApp("/", signedIn());
    await screen.findByText("Azul");

    await userEvent.type(screen.getByRole("searchbox", { name: "Search games" }), "siedler");

    await waitFor(() => expect(screen.queryByText("Azul")).not.toBeInTheDocument());
    expect(await screen.findByText("1 game")).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({ q: "siedler" });
    // The page waits for a pause, so a word does not cause one request for each letter.
    expect(server.requestsTo("POST", "/api/games/count").length).toBeLessThan(4);
  });

  it("clears the search with the clear button", async () => {
    startFakeServer({
      games: [catan, azul],
      gamesFor: (body) => (body.search ? [catan] : [catan, azul]),
    });
    renderApp("/?q=catan", signedIn());
    await waitFor(() => expect(screen.queryByText("Azul")).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));

    expect(await screen.findByText("Azul")).toBeInTheDocument();
  });
});

describe("the address", () => {
  it("restores the search, sort and filter after a reload", async () => {
    const filter = {
      version: 1,
      root: {
        kind: "group",
        operator: "and",
        not: false,
        children: [
          {
            kind: "criterion",
            not: false,
            criterion: "collectionStatus",
            match: { type: "isOneOf", values: ["own"] },
          },
        ],
      },
    };
    const server = startFakeServer({ games: [catan] });
    renderApp(
      `/?q=catan&sort=year&dir=desc&filter=${encodeURIComponent(JSON.stringify(filter))}`,
      signedIn(),
    );

    expect(await screen.findByText("Catan")).toBeInTheDocument();
    expect(server.requestsTo("POST", "/api/games/search").at(-1)?.json).toMatchObject({
      search: "catan",
      sort: "year",
      direction: "desc",
      filter,
    });
    expect(screen.getByRole("button", { name: /Edit Owned/ })).toBeInTheDocument();
  });

  it("ignores a filter in the address that is not valid", async () => {
    const server = startFakeServer({ games: [catan] });
    renderApp(
      `/?filter=${encodeURIComponent(JSON.stringify({ version: 2, root: 5 }))}`,
      signedIn(),
    );

    expect(await screen.findByText("Catan")).toBeInTheDocument();
    expect(server.requestsTo("POST", "/api/games/search").at(-1)?.json).not.toHaveProperty(
      "filter",
    );
  });
});

describe("the account", () => {
  it("shows the email of the signed-in organizer and signs out", async () => {
    startFakeServer({ games: [catan], email: "organizer@example.test" });
    const auth = signedIn();
    const router = renderApp("/", auth);
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(await screen.findByText("organizer@example.test")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/sign-in"));
    expect(auth.signedOut()).toBe(true);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("tells the organizer when the server starts to reject the session of an open page", async () => {
    const server = startFakeServer({ games: [catan, azul] });
    const auth = signedIn();
    const router = renderApp("/", auth);
    await screen.findByText("Catan");

    server.failNext("GET", /\/api\/me$/, 401, { error: "Sign in to continue." });
    // The page asks again when the person comes back to the window.
    focusManager.setFocused(false);
    focusManager.setFocused(true);

    expect(await screen.findByText(/session has ended/i)).toBeInTheDocument();

    // A change of the page keeps the person on it.
    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "Play count");
    expect(await screen.findByText("12 plays")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
    expect(auth.signedOut()).toBe(false);
  });
});

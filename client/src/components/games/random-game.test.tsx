import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const catan = makeGame(13, "Catan", { yearPublished: 1995, minPlayers: 3, maxPlayers: 4 });
const azul = makeGame(230802, "Azul", {
  yearPublished: 2017,
  imageUrl: "https://example.test/azul.jpg",
  minPlaytimeMinutes: 30,
  maxPlaytimeMinutes: 45,
});

const signedIn = () => fakeAuth({ accessToken: "valid-token" });

describe("the random game button", () => {
  it("shows the picked game with its year, players and playing time", async () => {
    startFakeServer({ games: [azul], randomFor: () => azul });
    renderApp("/", signedIn());
    await screen.findByText("1 game");

    await userEvent.click(screen.getByRole("button", { name: "Random game" }));

    const dialog = await screen.findByRole("dialog", { name: "Random game" });
    expect(await within(dialog).findByText("Azul")).toBeInTheDocument();
    expect(within(dialog).getByText("2017 · 2–4 players · 30–45 min")).toBeInTheDocument();
    expect(within(dialog).getByRole("img", { name: "Azul" })).toHaveAttribute(
      "src",
      "https://example.test/azul.jpg",
    );
  });

  it("leaves out a missing year instead of showing a dash", async () => {
    const undated = makeGame(1, "Undated", { yearPublished: null });
    startFakeServer({ games: [undated], randomFor: () => undated });
    renderApp("/", signedIn());
    await screen.findByText("1 game");

    await userEvent.click(screen.getByRole("button", { name: "Random game" }));

    const dialog = await screen.findByRole("dialog", { name: "Random game" });
    expect(await within(dialog).findByText("2–4 players · 30–60 min")).toBeInTheDocument();
  });

  it("shows a block for a game with no image", async () => {
    startFakeServer({ games: [catan] });
    renderApp("/", signedIn());
    await screen.findByText("1 game");

    await userEvent.click(screen.getByRole("button", { name: "Random game" }));

    expect(await screen.findByRole("img", { name: "No image for Catan" })).toBeInTheDocument();
  });

  it("picks again from the server, and closes", async () => {
    const server = startFakeServer({ games: [catan, azul] });
    renderApp("/", signedIn());
    await screen.findByText("2 games");

    await userEvent.click(screen.getByRole("button", { name: "Random game" }));
    const dialog = await screen.findByRole("dialog", { name: "Random game" });
    expect(await within(dialog).findByText("Catan")).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Pick again" }));
    expect(await within(dialog).findByText("Azul")).toBeInTheDocument();
    expect(server.requestsTo("POST", "/api/games/random")).toHaveLength(2);

    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Random game" })).not.toBeInTheDocument();
  });

  it("sends the filter and the search text of the page", async () => {
    const server = startFakeServer({
      games: [catan, azul],
      gamesFor: (body) => (body.search === "azul" ? [azul] : [catan, azul]),
      countFor: (body) => (body.search === "azul" ? 1 : 2),
    });
    renderApp("/?q=azul", signedIn());
    await screen.findByText("1 game");

    await userEvent.click(screen.getByRole("button", { name: "Random game" }));

    expect(await screen.findByRole("img", { name: "Azul" })).toBeInTheDocument();
    expect(server.requestsTo("POST", "/api/games/random")[0]?.json).toMatchObject({
      search: "azul",
    });
  });

  it("is disabled when no game matches", async () => {
    startFakeServer({ games: [] });
    renderApp("/", signedIn());
    await screen.findByText("0 games");

    expect(screen.getByRole("button", { name: "Random game" })).toBeDisabled();
  });

  it("tells the organizer when the pick fails", async () => {
    const server = startFakeServer({ games: [catan] });
    server.failNext("POST", /\/api\/games\/random$/, 500, { error: "boom" });
    renderApp("/", signedIn());
    await screen.findByText("1 game");

    await userEvent.click(screen.getByRole("button", { name: "Random game" }));

    expect(await screen.findByText("Could not pick a game. Try again.")).toBeInTheDocument();
  });
});

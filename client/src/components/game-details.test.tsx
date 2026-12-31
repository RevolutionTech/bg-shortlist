import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const signedIn = () => fakeAuth({ accessToken: "valid-token" });
const catan = makeGame(13, "Catan", { minPlayers: 3, maxPlayers: 4, weight: 2.3 });

const factOf = (dialog: HTMLElement, label: string) =>
  within(dialog).getByText(label).nextElementSibling;

describe("the details of a game on the games page", () => {
  it("shows the player counts, the publisher, the categories, the mechanics and the description", async () => {
    startFakeServer({
      games: [catan],
      details: {
        13: {
          description: "Trade &amp; build.&#10;&#10;Not <b>bold</b>.",
          primaryPublisher: "KOSMOS",
          categories: ["Economic", "Negotiation"],
          mechanics: ["Dice Rolling", "Trading"],
          playerCounts: [
            { players: 2, isPlus: false, isBest: false, isRecommended: false },
            { players: 3, isPlus: false, isBest: false, isRecommended: true },
            { players: 4, isPlus: false, isBest: true, isRecommended: true },
          ],
        },
      },
    });
    renderApp("/", signedIn());

    await userEvent.click(await screen.findByRole("button", { name: "Catan" }));

    const dialog = await screen.findByRole("dialog", { name: "Catan" });
    expect(await within(dialog).findByText("Dice Rolling, Trading")).toBeInTheDocument();
    expect(factOf(dialog, "Best with")).toHaveTextContent("4 players");
    expect(factOf(dialog, "Primary publisher")).toHaveTextContent("KOSMOS");
    expect(within(dialog).getByRole("region", { name: "Categories" })).toHaveTextContent(
      "Economic, Negotiation",
    );
    expect(factOf(dialog, "Recommended with")).toHaveTextContent("3–4 players");
    expect(factOf(dialog, "Weight")).toHaveTextContent("2.3");
    expect(within(dialog).getByRole("region", { name: "Description" })).toHaveTextContent(
      "Trade & build. Not <b>bold</b>.",
    );
    expect(within(dialog).getByRole("link", { name: /BoardGameGeek/ })).toHaveAttribute(
      "href",
      "https://boardgamegeek.com/boardgame/13",
    );

    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("says when the game has no description, poll, publisher or categories", async () => {
    startFakeServer({ games: [catan] });
    renderApp("/", signedIn());

    await userEvent.click(await screen.findByRole("button", { name: "Catan" }));

    const dialog = await screen.findByRole("dialog", { name: "Catan" });
    expect(await within(dialog).findByText("This game has no description.")).toBeInTheDocument();
    expect(factOf(dialog, "Best with")).toHaveTextContent("—");
    expect(factOf(dialog, "Primary publisher")).toHaveTextContent("—");
    expect(within(dialog).queryByRole("region", { name: "Categories" })).not.toBeInTheDocument();
  });

  it("keeps the known facts when the details do not load, and can try again", async () => {
    const server = startFakeServer({ games: [catan], details: { 13: { description: "Trade." } } });
    server.failNext("GET", /\/api\/games\/13$/, 500, {});
    renderApp("/", signedIn());

    await userEvent.click(await screen.findByRole("button", { name: "Catan" }));
    const dialog = await screen.findByRole("dialog", { name: "Catan" });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not load");
    expect(factOf(dialog, "Players")).toHaveTextContent("3–4 players");

    await userEvent.click(within(dialog).getByRole("button", { name: "Retry" }));
    expect(await within(dialog).findByText("Trade.")).toBeInTheDocument();
  });
});

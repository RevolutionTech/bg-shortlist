import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const games = [makeGame(1, "Catan"), makeGame(2, "Azul"), makeGame(3, "Wingspan")];

function startServer() {
  return startFakeServer({
    games,
    // Three games are owned. Every other filter leaves one.
    countFor: (body) => (body.filter ? 1 : 3),
  });
}

function renderGames() {
  return renderApp("/", fakeAuth({ accessToken: "valid-token" }));
}

async function addOwnedWithChip() {
  await userEvent.click(await screen.findByRole("button", { name: "Collection status" }));
  await userEvent.click(await screen.findByRole("checkbox", { name: "Owned" }));
  await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
}

describe("quick filter chips", () => {
  it("shows the chips that the organizer chose, with no value yet", async () => {
    startServer();
    renderGames();

    await screen.findByRole("button", { name: "Collection status" });
    const chips = screen.getByRole("list", { name: "Quick filters" });
    expect(within(chips).getByRole("button", { name: "Collection status" })).toBeInTheDocument();
    expect(
      within(chips).getByRole("button", { name: "Recommended player count" }),
    ).toBeInTheDocument();
    expect(within(chips).getByRole("button", { name: "Playing time" })).toBeInTheDocument();
    expect(within(chips).queryByRole("button", { name: "Tags" })).not.toBeInTheDocument();
  });

  it("opens the sheet of the criterion and adds the criterion to the main group", async () => {
    const server = startServer();
    renderGames();
    expect(await screen.findByText("3 games")).toBeInTheDocument();

    await userEvent.click(await screen.findByRole("button", { name: "Collection status" }));
    expect(
      await screen.findByRole("heading", { name: "Add: Collection status" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: "Owned" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("1 game")).toBeInTheDocument();
    expect(server.requestsTo("POST", "/api/games/count").at(-1)?.json).toEqual({
      filter: {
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
      },
    });
  });

  it("shows the value on the chip and the number of criteria on the Filter button", async () => {
    startServer();
    renderGames();

    await addOwnedWithChip();

    expect(await screen.findByRole("button", { name: "Edit Owned" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Collection status" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("1 criteria")).toBeInTheDocument();
  });

  it("edits the criterion when the organizer taps the chip again", async () => {
    startServer();
    renderGames();
    await addOwnedWithChip();

    await userEvent.click(await screen.findByRole("button", { name: "Edit Owned" }));
    expect(
      await screen.findByRole("heading", { name: "Edit: Collection status" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Owned" })).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: "Wishlist" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(
      await screen.findByRole("button", { name: "Edit Owned or Wishlist" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("1 criteria")).toBeInTheDocument();
  });

  it("leaves the filter as it was when the organizer cancels", async () => {
    const server = startServer();
    renderGames();
    await screen.findByText("3 games");

    await userEvent.click(await screen.findByRole("button", { name: "Playing time" }));
    await userEvent.type(await screen.findByLabelText("Minutes"), "45");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByRole("button", { name: "Playing time" })).toBeInTheDocument();
    expect(screen.queryByLabelText("1 criteria")).not.toBeInTheDocument();
    expect(
      server
        .requestsTo("POST", "/api/games/count")
        .every((request) => !(request.json as { filter?: unknown }).filter),
    ).toBe(true);
  });

  it("clears a criterion with the cross on its chip", async () => {
    startServer();
    renderGames();
    await addOwnedWithChip();
    expect(await screen.findByText("1 game")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Clear Owned" }));

    expect(await screen.findByText("3 games")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collection status" })).toBeInTheDocument();
  });

  it("adds a chip for a criterion that the organizer chooses in Edit chips", async () => {
    startServer();
    renderGames();

    await userEvent.click(await screen.findByRole("button", { name: "Edit chips" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Tags" }));
    await userEvent.click(screen.getByRole("button", { name: "Save chips" }));
    expect(await screen.findByRole("button", { name: "Tags" })).toBeInTheDocument();
  });

  it("saves the chips that the organizer chooses, in the order of the criteria", async () => {
    const server = startServer();
    renderGames();

    await userEvent.click(await screen.findByRole("button", { name: "Edit chips" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Collection status" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Tags" }));
    await userEvent.click(screen.getByRole("button", { name: "Save chips" }));

    await waitFor(() =>
      expect(server.requestsTo("PUT", "/api/settings/chips")[0]?.json).toEqual({
        criteria: ["playingTime", "recommendedPlayerCount", "tags"],
      }),
    );
    expect(await screen.findByRole("button", { name: "Tags" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Collection status" })).not.toBeInTheDocument();
  });

  it("clears the whole filter with Clear filter", async () => {
    startServer();
    renderGames();
    await addOwnedWithChip();
    expect(await screen.findByText("1 game")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Clear filter" }));

    expect(await screen.findByText("3 games")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear filter" })).not.toBeInTheDocument();
  });
});

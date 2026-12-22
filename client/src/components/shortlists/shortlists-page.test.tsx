import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGame, makeShortlist, makeShortlistGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const signedIn = () => fakeAuth({ accessToken: "valid-token" });

describe("the shortlists page", () => {
  it("sends a visitor who is not signed in to the sign-in page", async () => {
    const router = renderApp("/shortlists", fakeAuth({ accessToken: null }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("groups the shortlists as Open, Draft and Past, with dates, place and counts", async () => {
    const games = [makeShortlistGame(makeGame(1, "Catan")), makeShortlistGame(makeGame(2, "Azul"))];
    startFakeServer({
      shortlists: [
        makeShortlist("a", "Old night", {
          phase: "past",
          startDate: "2000-01-01",
          endDate: "2000-01-01",
        }),
        makeShortlist("b", "Next draft", { phase: "draft", games }),
        makeShortlist("c", "Friday night", {
          phase: "open",
          location: "The cafe",
          games,
          participants: [{ id: "p1", name: "Sam", color: "red", responded: true }],
        }),
      ],
    });
    renderApp("/shortlists", signedIn());

    const open = await screen.findByRole("region", { name: "Open" });
    expect(within(open).getByText("Friday night")).toBeInTheDocument();
    expect(within(open).getByText(/The cafe/)).toBeInTheDocument();
    expect(within(open).getByText("2 games · 1 person")).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Draft" })).getByText("Next draft"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Past" })).getByText("Old night"),
    ).toBeInTheDocument();
  });

  it("opens a shortlist from its card", async () => {
    startFakeServer({ shortlists: [makeShortlist("b", "Next draft")] });
    const router = renderApp("/shortlists", signedIn());

    await userEvent.click(await screen.findByRole("link", { name: /Next draft/ }));

    expect(router.state.location.pathname).toBe("/shortlists/b");
  });

  it("explains how to make the first shortlist", async () => {
    startFakeServer({ shortlists: [] });
    renderApp("/shortlists", signedIn());

    expect(await screen.findByText(/No shortlists yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "games page" })).toHaveAttribute("href", "/");
  });

  it("shows an error with a Retry button", async () => {
    const server = startFakeServer({ shortlists: [makeShortlist("b", "Next draft")] });
    server.failNext("GET", /\/api\/shortlists$/, 500, { error: "boom" });
    renderApp("/shortlists", signedIn());

    expect(await screen.findByText("Could not load the shortlists.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Next draft")).toBeInTheDocument();
  });

  it("links to the games page and the shortlists page from the header", async () => {
    startFakeServer({ shortlists: [] });
    const router = renderApp("/shortlists", signedIn());
    await screen.findByText(/No shortlists yet/);

    await userEvent.click(
      within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Games" }),
    );

    expect(router.state.location.pathname).toBe("/");
  });
});

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const signedIn = () => fakeAuth({ accessToken: "valid-token" });
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const catan = makeGame(13, "Catan");

async function openAccountMenu() {
  await screen.findByText("Catan");
  await userEvent.click(screen.getByRole("button", { name: /^Account/ }));
}

describe("sync status in the account menu", () => {
  it("shows how long ago the data was synced", async () => {
    startFakeServer({
      games: [catan],
      syncStatus: {
        lastSuccessfulSyncAt: hoursAgo(3),
        jobs: [{ job: "collection", lastSuccessAt: hoursAgo(3), lastFailure: null }],
      },
    });
    renderApp("/", signedIn());

    await openAccountMenu();

    expect(await screen.findByText("3 hours ago")).toBeInTheDocument();
    expect(screen.getByText(/Data synced/)).toBeInTheDocument();
  });

  it("says when the data was never synced", async () => {
    startFakeServer({ games: [catan] });
    renderApp("/", signedIn());

    await openAccountMenu();

    expect(await screen.findByText("Data not synced yet")).toBeInTheDocument();
  });

  it("lists each job with its last success and its newer error in a dialog", async () => {
    startFakeServer({
      games: [catan],
      syncStatus: {
        lastSuccessfulSyncAt: hoursAgo(2),
        jobs: [
          { job: "collection", lastSuccessAt: hoursAgo(2), lastFailure: null },
          {
            job: "plays",
            lastSuccessAt: hoursAgo(30),
            lastFailure: { at: hoursAgo(1), error: "BGG answered 429" },
          },
        ],
      },
    });
    renderApp("/", signedIn());

    await openAccountMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: /Sync status/ }));

    const dialog = await screen.findByRole("dialog", { name: "Sync status" });
    const rows = within(dialog).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText("collection")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).queryByText(/Failed/)).not.toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText("plays")).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText(/BGG answered 429/)).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText("1 day ago")).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Sync status" })).not.toBeInTheDocument();
  });

  it("warns on the Account button when a job has an error newer than its success", async () => {
    startFakeServer({
      games: [catan],
      syncStatus: {
        lastSuccessfulSyncAt: hoursAgo(30),
        jobs: [
          {
            job: "plays",
            lastSuccessAt: hoursAgo(30),
            lastFailure: { at: hoursAgo(1), error: "boom" },
          },
        ],
      },
    });
    renderApp("/", signedIn());

    expect(
      await screen.findByRole("button", { name: "Account, a sync failed" }),
    ).toBeInTheDocument();
  });

  it("shows no warning when every job last succeeded", async () => {
    startFakeServer({
      games: [catan],
      syncStatus: {
        lastSuccessfulSyncAt: hoursAgo(1),
        jobs: [{ job: "plays", lastSuccessAt: hoursAgo(1), lastFailure: null }],
      },
    });
    renderApp("/", signedIn());
    await screen.findByText("Catan");

    expect(screen.getByRole("button", { name: "Account" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sync failed/ })).not.toBeInTheDocument();
  });

  it("says when no sync has run, in the dialog", async () => {
    startFakeServer({ games: [catan] });
    renderApp("/", signedIn());

    await openAccountMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: /Sync status/ }));

    expect(await screen.findByText("No sync has run yet.")).toBeInTheDocument();
  });
});

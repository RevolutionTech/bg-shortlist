import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type FakeShortlist,
  makeGame,
  makeShortlist,
  makeShortlistGame,
  startFakeServer,
} from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const signedIn = () => fakeAuth({ accessToken: "valid-token" });

const catan = makeGame(13, "Catan", {
  minPlayers: 3,
  maxPlayers: 4,
  minPlaytimeMinutes: 60,
  maxPlaytimeMinutes: 120,
});
const azul = makeGame(230802, "Azul");
const wingspan = makeGame(266192, "Wingspan");
const sam = { participantId: "p1", name: "Sam", color: "red" };
const robin = { participantId: "p2", name: "Robin", color: "blue" };
const alex = { participantId: "p3", name: "Alex", color: "green" };

function openShortlist(changes: Partial<FakeShortlist> = {}) {
  return makeShortlist("s1", "Friday night", {
    phase: "open",
    location: "The cafe",
    note: "Bring snacks.",
    sourceFilter: { id: "00000000-0000-4000-8000-000000000001", name: "Quick games" },
    games: [
      makeShortlistGame(azul),
      makeShortlistGame(catan, { upVoters: [sam, robin], downVoters: [alex] }),
      makeShortlistGame(wingspan, { upVoters: [sam] }),
    ],
    participants: [
      { id: "p1", name: "Sam", color: "red", responded: true },
      { id: "p2", name: "Robin", color: "blue", responded: true },
      { id: "p3", name: "Alex", color: "green", responded: false },
    ],
    ...changes,
  });
}

const rowNames = () =>
  within(screen.getByRole("list", { name: "Games in the shortlist" }))
    .getAllByRole("listitem", { name: "" })
    .filter((item) => item.querySelector("span.font-medium"))
    .map((item) => item.querySelector("span.font-medium")?.textContent);

describe("the thumbnails of a shortlist", () => {
  it("shows the image of a game that has one, and none for a game without one", async () => {
    const withImage = makeGame(13, "Catan", { imageUrl: "https://images.example/catan.jpg" });
    const withoutImage = makeGame(230802, "Azul");
    startFakeServer({
      shortlists: [
        openShortlist({ games: [makeShortlistGame(withImage), makeShortlistGame(withoutImage)] }),
      ],
    });
    renderApp("/shortlists/s1", signedIn());
    const list = await screen.findByRole("list", { name: "Games in the shortlist" });

    const withImageRow = within(list).getByText("Catan").closest("li") as HTMLElement;
    const withoutImageRow = within(list).getByText("Azul").closest("li") as HTMLElement;
    expect(within(withImageRow).getByRole("presentation")).toHaveAttribute(
      "src",
      "https://images.example/catan.jpg",
    );
    expect(within(withoutImageRow).queryByRole("presentation")).not.toBeInTheDocument();
  });
});

describe("the details of a shortlist", () => {
  it("shows the name, the dates, the place, the note and the link to the source filter", async () => {
    startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());

    expect(await screen.findByRole("heading", { name: "Friday night" })).toBeInTheDocument();
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.getByText(/The cafe/)).toBeInTheDocument();
    expect(screen.getByText("Bring snacks.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Quick games" })).toHaveAttribute(
      "href",
      "/?saved=00000000-0000-4000-8000-000000000001",
    );
  });

  it("links to the participant page of the shortlist", async () => {
    startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());

    const link = await screen.findByRole("link", { name: "Open participant page" });
    expect(link).toHaveAttribute("href", "/s/tokens1");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("lists the games with the best score first, with both counts, players and time", async () => {
    startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());

    await screen.findByText("Catan");

    expect(rowNames()).toEqual(["Wingspan", "Catan", "Azul"]);
    const catanVotes = screen.getByRole("group", { name: "Votes for Catan" });
    expect(catanVotes).toHaveTextContent("Thumbs up:2");
    expect(catanVotes).toHaveTextContent("Thumbs down:1");
    expect(screen.getByRole("group", { name: "Votes for Wingspan" })).toHaveTextContent(
      "Thumbs up:1Thumbs down:0",
    );
    expect(screen.getByText("3–4 players · 60–120 min")).toBeInTheDocument();
  });

  it("shows the names of people who gave a thumbs up and of people who gave a thumbs down", async () => {
    startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());

    await screen.findByText("Catan");

    const up = screen.getByRole("list", { name: "Thumbs up from Catan" });
    expect(within(up).getByText("Sam")).toBeInTheDocument();
    expect(within(up).getByText("Robin")).toBeInTheDocument();
    const down = screen.getByRole("list", { name: "Thumbs down from Catan" });
    expect(within(down).getByText("Alex")).toBeInTheDocument();
    expect(within(down).queryByText("Sam")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Thumbs down from Wingspan" }),
    ).not.toBeInTheDocument();
  });

  it("asks the server for another sort when the organizer picks one", async () => {
    const server = startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "Name");

    await waitFor(() => expect(rowNames()).toEqual(["Azul", "Catan", "Wingspan"]));
    expect(server.requestsTo("GET", "/api/shortlists/s1").at(-1)?.url.search).toBe(
      "?sort=name&dir=asc",
    );
  });

  it("switches the direction of the sort", async () => {
    const server = startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: /Switch to ascending/ }));

    await waitFor(() => expect(rowNames()).toEqual(["Azul", "Catan", "Wingspan"]));
    expect(server.requestsTo("GET", "/api/shortlists/s1").at(-1)?.url.search).toBe(
      "?sort=votes&dir=asc",
    );
  });

  it("shows who has responded and who has not", async () => {
    startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());

    const responded = await screen.findByRole("region", { name: "Responded" });
    const notResponded = screen.getByRole("region", { name: "Not responded" });

    expect(within(responded).getByText("Sam")).toBeInTheDocument();
    expect(within(responded).getByText("Robin")).toBeInTheDocument();
    expect(within(notResponded).getByText("Alex")).toBeInTheDocument();
    expect(within(notResponded).queryByText("Sam")).not.toBeInTheDocument();
  });

  it("says that a Draft has no responses yet", async () => {
    startFakeServer({ shortlists: [openShortlist({ phase: "draft", participants: [] })] });
    renderApp("/shortlists/s1", signedIn());

    expect(
      await screen.findByText("People can join after you open the shortlist."),
    ).toBeInTheDocument();
  });

  it("says when the shortlist does not exist", async () => {
    startFakeServer({ shortlists: [] });
    renderApp("/shortlists/missing", signedIn());

    expect(await screen.findByText("This shortlist does not exist.")).toBeInTheDocument();
  });
});

describe("the name of a shortlist", () => {
  const editButton = () => screen.findByRole("button", { name: "Edit details" });

  it("follows a new location when the location and the dates made the name", async () => {
    const generated = "The cafe · May 1 – May 2, 2999";
    const server = startFakeServer({ shortlists: [openShortlist({ name: generated })] });
    renderApp("/shortlists/s1", signedIn());
    await userEvent.click(await editButton());
    const dialog = await screen.findByRole("dialog", { name: "Edit details" });

    await userEvent.clear(within(dialog).getByLabelText("Location (optional)"));
    await userEvent.type(within(dialog).getByLabelText("Location (optional)"), "The library");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(server.requestsTo("PATCH", "/api/shortlists/s1")[0]?.json).toMatchObject({
        name: "The library · May 1 – May 2, 2999",
      }),
    );
  });

  it("stays when the organizer typed it", async () => {
    const server = startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await userEvent.click(await editButton());
    const dialog = await screen.findByRole("dialog", { name: "Edit details" });

    await userEvent.type(within(dialog).getByLabelText("Location (optional)"), " downtown");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(server.requestsTo("PATCH", "/api/shortlists/s1")[0]?.json).toMatchObject({
        name: "Friday night",
        location: "The cafe downtown",
      }),
    );
  });
});

describe("removing the games with no thumbs up", () => {
  const removeButton = () =>
    screen.queryByRole("button", { name: "Remove games with no thumbs up" });

  it("asks first, and removes also a game with only a thumbs down", async () => {
    startFakeServer({
      shortlists: [
        openShortlist({
          games: [
            makeShortlistGame(azul),
            makeShortlistGame(catan, { downVoters: [alex] }),
            makeShortlistGame(wingspan, { upVoters: [sam] }),
          ],
        }),
      ],
    });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Azul");

    await userEvent.click(removeButton() as HTMLElement);
    const dialog = await screen.findByRole("dialog", { name: "Remove games with no thumbs up?" });
    expect(dialog).toHaveTextContent("2 games with no thumbs up");
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove games" }));

    await waitFor(() => expect(rowNames()).toEqual(["Wingspan"]));
    expect(removeButton()).not.toBeInTheDocument();
  });

  it.each([
    [
      "no game has a thumbs up",
      { games: [makeShortlistGame(azul), makeShortlistGame(catan, { downVoters: [alex] })] },
    ],
    ["the shortlist is a draft", { phase: "draft" as const }],
    ["the shortlist is over", { phase: "past" as const }],
  ])("is not offered when %s", async (_case, changes) => {
    startFakeServer({ shortlists: [openShortlist(changes)] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Azul");

    expect(removeButton()).not.toBeInTheDocument();
  });
});

describe("the details of a game in a shortlist", () => {
  it("opens from the name of the game", async () => {
    startFakeServer({
      shortlists: [openShortlist()],
      details: { 13: { description: "Trade and build." } },
    });
    renderApp("/shortlists/s1", signedIn());

    await userEvent.click(await screen.findByRole("button", { name: "Catan" }));

    const dialog = await screen.findByRole("dialog", { name: "Catan" });
    expect(await within(dialog).findByText("Trade and build.")).toBeInTheDocument();
  });
});

describe("changing the games", () => {
  it("removes a game from the list", async () => {
    const server = startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "Remove Azul" }));

    await waitFor(() => expect(screen.queryByText("Azul")).not.toBeInTheDocument());
    expect(server.requestsTo("DELETE", "/api/shortlists/s1/games/230802")).toHaveLength(1);
  });

  it("adds a game that a name search finds, and shows the games that are in already", async () => {
    const searchable = makeGame(9209, "Ticket to Ride");
    const server = startFakeServer({
      games: [catan, azul, wingspan, searchable],
      gamesFor: ({ search }) =>
        [catan, azul, wingspan, searchable].filter((game) =>
          game.name.toLowerCase().includes((search ?? "").toLowerCase()),
        ),
      shortlists: [openShortlist()],
    });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "Add game" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a game" });
    await userEvent.type(within(dialog).getByLabelText("Search games to add"), "t");

    const results = await within(dialog).findByRole("list", { name: "Search results" });
    await within(results).findByText("Ticket to Ride");
    expect(within(results).getAllByText("Added")).toHaveLength(1);
    await userEvent.click(within(results).getByRole("button", { name: "Add Ticket to Ride" }));

    await waitFor(() => expect(within(dialog).getAllByText("Added")).toHaveLength(2));
    expect(server.requestsTo("POST", "/api/shortlists/s1/games")[0]?.json).toEqual({ bggId: 9209 });
    expect(server.requestsTo("POST", "/api/games/search").at(-1)?.json).not.toHaveProperty(
      "filter",
    );
  });

  it("shows the image of each game in the search results", async () => {
    const withImage = makeGame(9209, "Ticket to Ride", {
      imageUrl: "https://images.example/ticket-to-ride.jpg",
    });
    const withoutImage = makeGame(9210, "Tichu");
    startFakeServer({
      games: [catan, withImage, withoutImage],
      gamesFor: () => [withImage, withoutImage],
      shortlists: [openShortlist()],
    });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "Add game" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a game" });
    await userEvent.type(within(dialog).getByLabelText("Search games to add"), "ti");

    const results = await within(dialog).findByRole("list", { name: "Search results" });
    await within(results).findByText("Tichu");
    const withImageRow = within(results).getByText("Ticket to Ride").closest("li") as HTMLElement;
    const withoutImageRow = within(results).getByText("Tichu").closest("li") as HTMLElement;
    expect(within(withImageRow).getByRole("presentation")).toHaveAttribute(
      "src",
      "https://images.example/ticket-to-ride.jpg",
    );
    expect(within(withoutImageRow).queryByRole("presentation")).not.toBeInTheDocument();
  });

  it("shows the refusal of the server when a game cannot be added", async () => {
    const server = startFakeServer({ games: [catan], shortlists: [openShortlist({ games: [] })] });
    server.failNext("POST", /\/games$/, 409, { error: "too_many_games", count: 500, limit: 500 });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByRole("heading", { name: "Friday night" });

    await userEvent.click(screen.getByRole("button", { name: "Add game" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a game" });
    await userEvent.type(within(dialog).getByLabelText("Search games to add"), "cat");
    await userEvent.click(await within(dialog).findByRole("button", { name: "Add Catan" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "A shortlist holds at most 500.",
    );
  });
});

describe("editing the details", () => {
  it("changes the name, and sends the other fields with it", async () => {
    const server = startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit details" });
    expect(within(dialog).getByLabelText("Location (optional)")).toHaveValue("The cafe");
    await userEvent.clear(within(dialog).getByLabelText("Name"));
    await userEvent.type(within(dialog).getByLabelText("Name"), "Saturday night");
    await userEvent.clear(within(dialog).getByLabelText("Note (optional)"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { name: "Saturday night" })).toBeInTheDocument();
    expect(server.requestsTo("PATCH", "/api/shortlists/s1")[0]?.json).toEqual({
      name: "Saturday night",
      startDate: "2999-05-01",
      endDate: "2999-05-02",
      location: "The cafe",
      note: null,
    });
  });
});

describe("opening, sharing and deleting", () => {
  it("opens a Draft after the organizer confirms", async () => {
    const server = startFakeServer({ shortlists: [openShortlist({ phase: "draft" })] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");
    expect(screen.getByText(/This is a draft/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(server.requestsTo("POST", "/api/shortlists/s1/open")).toHaveLength(0);
    await userEvent.click(await screen.findByRole("button", { name: "Open shortlist" }));

    await waitFor(() => expect(screen.queryByText(/This is a draft/)).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
    expect(server.requestsTo("POST", "/api/shortlists/s1/open")).toHaveLength(1);
  });

  it("has no Open button for a shortlist that is open already", async () => {
    startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    expect(screen.queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
  });

  it("shows the share link and the QR code of an Open shortlist, and copies the link", async () => {
    startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    const dialog = await screen.findByRole("dialog", { name: "Share" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Copy" }));

    const link = `${window.location.origin}/s/tokens1`;
    expect(within(dialog).getByLabelText("Share link")).toHaveValue(link);
    expect(
      await within(dialog).findByRole("img", { name: "QR code of the share link" }),
    ).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(link);
    expect(await within(dialog).findByText("Link copied.")).toBeInTheDocument();
  });

  it("tells that a Draft is not open yet, and shows no QR code", async () => {
    startFakeServer({ shortlists: [openShortlist({ phase: "draft" })] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    const dialog = await screen.findByRole("dialog", { name: "Share" });

    expect(within(dialog).getByText(/Not open yet/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Share link")).toBeInTheDocument();
    expect(within(dialog).queryByRole("img")).not.toBeInTheDocument();
  });

  it("deletes the shortlist after the organizer confirms, and goes back to the list", async () => {
    const server = startFakeServer({ shortlists: [openShortlist()] });
    const router = renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(server.requestsTo("DELETE", "/api/shortlists/s1")).toHaveLength(0);
    await userEvent.click(await screen.findByRole("button", { name: "Delete shortlist" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/shortlists"));
    expect(server.requestsTo("DELETE", "/api/shortlists/s1")).toHaveLength(1);
  });
});

describe("a Past shortlist", () => {
  const past = () => openShortlist({ phase: "past" });

  it("is read-only, and keeps Share and Delete", async () => {
    const server = startFakeServer({ shortlists: [past()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    expect(screen.queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit details" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add game" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Azul" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(server.requestsTo("GET", "/api/shortlists/s1/update")).toHaveLength(0);
  });

  it("shows no QR code, because people cannot mark games any more", async () => {
    startFakeServer({ shortlists: [past()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    const dialog = await screen.findByRole("dialog", { name: "Share" });

    expect(within(dialog).queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("the update from the filter", () => {
  const update = {
    updateAvailable: true as const,
    adds: [{ bggId: 9209, name: "Ticket to Ride" }],
    removes: [{ bggId: 230802, name: "Azul" }],
    resultCount: 3,
  };

  it("shows no banner when nothing changed", async () => {
    startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    expect(screen.queryByRole("status", { name: "Update available" })).not.toBeInTheDocument();
  });

  it("shows the adds and removes by name, and applies them after the organizer confirms", async () => {
    const server = startFakeServer({
      games: [catan, azul, wingspan, makeGame(9209, "Ticket to Ride")],
      shortlists: [openShortlist()],
      updates: { s1: update },
    });
    renderApp("/shortlists/s1", signedIn());
    const banner = await screen.findByRole("status", { name: "Update available" });
    expect(banner).toHaveTextContent("1 game to add. 1 game to remove.");

    await userEvent.click(within(banner).getByRole("button", { name: "Update from filter" }));
    const dialog = await screen.findByRole("dialog", { name: "Update from filter" });
    expect(
      within(within(dialog).getByRole("region", { name: "Games to add" })).getByText(
        "Ticket to Ride",
      ),
    ).toBeInTheDocument();
    expect(
      within(within(dialog).getByRole("region", { name: "Games to remove" })).getByText("Azul"),
    ).toBeInTheDocument();
    expect(server.requestsTo("POST", "/api/shortlists/s1/update")).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply update" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText("Ticket to Ride")).toBeInTheDocument();
    expect(screen.queryByText("Azul")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("status", { name: "Update available" })).not.toBeInTheDocument(),
    );
  });

  it("does not let the organizer apply an update that makes the list too big", async () => {
    startFakeServer({
      shortlists: [openShortlist()],
      updates: { s1: { ...update, resultCount: 501 } },
    });
    renderApp("/shortlists/s1", signedIn());

    await userEvent.click(await screen.findByRole("button", { name: "Update from filter" }));
    const dialog = await screen.findByRole("dialog", { name: "Update from filter" });

    expect(within(dialog).getByRole("alert")).toHaveTextContent("the list would have 501 games");
    expect(within(dialog).getByRole("button", { name: "Apply update" })).toBeDisabled();
  });

  it("shows the refusal of the server", async () => {
    const server = startFakeServer({ shortlists: [openShortlist()], updates: { s1: update } });
    server.failNext("POST", /\/update$/, 409, { error: "shortlist_past" });
    renderApp("/shortlists/s1", signedIn());

    await userEvent.click(await screen.findByRole("button", { name: "Update from filter" }));
    const dialog = await screen.findByRole("dialog", { name: "Update from filter" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Apply update" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("This shortlist is over.");
  });
});

describe("on a phone", () => {
  function stubPhone() {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })),
    );
  }

  it("puts edit and delete in a More actions menu", async () => {
    stubPhone();
    startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));

    expect(await screen.findByRole("menuitem", { name: "Edit details" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
  });

  it("removes a game from a menu on the row", async () => {
    stubPhone();
    const server = startFakeServer({ shortlists: [openShortlist()] });
    renderApp("/shortlists/s1", signedIn());
    await screen.findByText("Catan");

    await userEvent.click(screen.getByRole("button", { name: "More actions for Azul" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Remove from shortlist" }));

    await waitFor(() => expect(screen.queryByText("Azul")).not.toBeInTheDocument());
    expect(server.requestsTo("DELETE", "/api/shortlists/s1/games/230802")).toHaveLength(1);
  });
});

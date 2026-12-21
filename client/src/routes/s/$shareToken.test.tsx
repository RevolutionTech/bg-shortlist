import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeShareGame, makeShareView, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const STORAGE_KEY = "bg-shortlist.participant";
const VALID_DEVICE_TOKEN = "d".repeat(43);
const visitor = () => fakeAuth({ accessToken: null });

const catan = makeShareGame(13, "Catan", { year_published: 1995 });
const azul = makeShareGame(230802, "Azul", { year_published: 2017 });

function savedParticipant(changes: Record<string, unknown> = {}) {
  return {
    [STORAGE_KEY]: JSON.stringify({
      deviceToken: VALID_DEVICE_TOKEN,
      name: "Sam",
      color: "purple",
      ...changes,
    }),
  };
}

const storedParticipant = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
const gameNames = () =>
  within(screen.getByRole("list", { name: "Games" }))
    .getAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);
const cardOf = (name: string) =>
  within(screen.getByRole("list", { name: "Games" }))
    .getByRole("heading", { name })
    .closest("li") as HTMLElement;
const toggleOf = (name: string) =>
  within(cardOf(name)).getByRole("button", { name: `Interested in ${name}` });

describe("joining", () => {
  it("asks for a name on the first visit and joins when the person submits it", async () => {
    const fake = startFakeServer({ shares: { abc: makeShareView({ games: [catan] }) } });
    renderApp("/s/abc", visitor());

    expect(await screen.findByRole("heading", { name: "Friday game night" })).toBeInTheDocument();
    expect(screen.queryByText(/^You:/)).not.toBeInTheDocument();
    expect(toggleOf("Catan")).toBeDisabled();

    await userEvent.type(screen.getByRole("textbox", { name: "Your name" }), "Sam");
    await userEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(await screen.findByText("You:")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Your name" })).toHaveTextContent("Sam");
    expect(toggleOf("Catan")).toBeEnabled();
    const [join] = fake.requestsTo("POST", "/api/share/abc/participant");
    expect(join?.json).toEqual({ name: "Sam" });
    expect(join?.headers.get("x-device-token")).toMatch(/^[A-Za-z0-9_-]{43,}$/);
    expect(storedParticipant()).toMatchObject({
      name: "Sam",
      deviceToken: join?.headers.get("x-device-token"),
    });
  });

  it("joins at once with the saved name and asks for the saved color", async () => {
    const fake = startFakeServer({ shares: { abc: makeShareView({ games: [catan] }) } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });

    expect(await screen.findByText("You:")).toBeInTheDocument();

    expect(screen.queryByRole("textbox", { name: "Your name" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Your name" })).toHaveTextContent("Sam");
    const [join] = fake.requestsTo("POST", "/api/share/abc/participant");
    expect(join?.json).toEqual({ name: "Sam", preferredColor: "purple" });
    expect(join?.headers.get("x-device-token")).toBe(VALID_DEVICE_TOKEN);
  });

  it("keeps the color that the server gave and uses it on the next visit", async () => {
    startFakeServer({ shares: { abc: makeShareView() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant({ color: "bogus" }) });

    await screen.findByText("You:");

    // The saved color was not valid, so the server chose one, and the page saved that one.
    expect(storedParticipant().color).toBe("red");
  });

  it("makes a new device token when the saved one is not valid", async () => {
    const fake = startFakeServer({ shares: { abc: makeShareView() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant({ deviceToken: "short" }) });

    await screen.findByText("You:");

    const [join] = fake.requestsTo("POST", "/api/share/abc/participant");
    expect(join?.headers.get("x-device-token")).toMatch(/^[A-Za-z0-9_-]{43,}$/);
    expect(join?.headers.get("x-device-token")).not.toBe("short");
  });

  it("sends no organizer token", async () => {
    const fake = startFakeServer({ shares: { abc: makeShareView() } });
    renderApp("/s/abc", visitor());

    await screen.findByRole("heading", { name: "Friday game night" });

    for (const request of fake.requests) expect(request.headers.get("authorization")).toBeNull();
  });

  it("shows the name form with the saved name when the automatic join fails", async () => {
    const fake = startFakeServer({ shares: { abc: makeShareView({ games: [catan] }) } });
    fake.failNext("POST", /\/participant$/, 500, { error: "boom" });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not join");
    expect(screen.getByRole("textbox", { name: "Your name" })).toHaveValue("Sam");
  });
});

describe("marking games", () => {
  const openWithGames = () =>
    makeShareView({
      games: [azul, catan],
      participants: [{ id: "p9", name: "Robin", color: "blue" }],
    });

  it("sends the mark and updates the vote count and the voters", async () => {
    const fake = startFakeServer({ shares: { abc: openWithGames() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });
    await screen.findByText("You:");
    expect(within(cardOf("Catan")).getByText("0 votes")).toBeInTheDocument();

    await userEvent.click(toggleOf("Catan"));

    await waitFor(() => expect(toggleOf("Catan")).toHaveAttribute("aria-pressed", "true"));
    expect(within(cardOf("Catan")).getByText("1 vote")).toBeInTheDocument();
    expect(
      within(within(cardOf("Catan")).getByRole("list", { name: "Voters for Catan" })).getByText(
        "Sam",
      ),
    ).toBeInTheDocument();
    const [put] = fake.requestsTo("PUT", "/api/share/abc/interests/13");
    expect(put?.json).toEqual({ interested: true });
    expect(put?.headers.get("x-device-token")).toBe(VALID_DEVICE_TOKEN);
    expect(toggleOf("Azul")).toHaveAttribute("aria-pressed", "false");
  });

  it("removes the mark when the person taps the game again", async () => {
    const fake = startFakeServer({ shares: { abc: openWithGames() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });
    await screen.findByText("You:");
    await userEvent.click(toggleOf("Catan"));
    await waitFor(() => expect(toggleOf("Catan")).toHaveAttribute("aria-pressed", "true"));

    await userEvent.click(toggleOf("Catan"));

    await waitFor(() => expect(toggleOf("Catan")).toHaveAttribute("aria-pressed", "false"));
    expect(within(cardOf("Catan")).getByText("0 votes")).toBeInTheDocument();
    expect(fake.requestsTo("PUT", "/api/share/abc/interests/13").map((r) => r.json)).toEqual([
      { interested: true },
      { interested: false },
    ]);
  });

  it("undoes the mark and shows an error when the server refuses it", async () => {
    const fake = startFakeServer({ shares: { abc: openWithGames() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });
    await screen.findByText("You:");
    fake.failNext("PUT", /interests\/13$/, 500, { error: "boom" });

    await userEvent.click(toggleOf("Catan"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save your mark for Catan",
    );
    expect(toggleOf("Catan")).toHaveAttribute("aria-pressed", "false");
    expect(within(cardOf("Catan")).getByText("0 votes")).toBeInTheDocument();
  });

  it("shows the marks of other people with their names", async () => {
    startFakeServer({
      shares: {
        abc: makeShareView({
          games: [catan],
          participants: [{ id: "p9", name: "Robin", color: "blue" }],
          interests: [{ participant_id: "p9", bgg_id: 13 }],
        }),
      },
    });
    renderApp("/s/abc", visitor());

    const voters = await screen.findByRole("list", { name: "Voters for Catan" });

    expect(within(voters).getByText("Robin")).toBeInTheDocument();
    expect(within(cardOf("Catan")).getByText("1 vote")).toBeInTheDocument();
  });

  it("shows the number of players and the playing time of a game", async () => {
    startFakeServer({
      shares: {
        abc: makeShareView({
          games: [
            makeShareGame(13, "Catan", {
              min_players: 3,
              max_players: 4,
              min_playtime_minutes: 60,
              max_playtime_minutes: 120,
            }),
          ],
        }),
      },
    });
    renderApp("/s/abc", visitor());

    await screen.findByRole("heading", { name: "Catan" });

    expect(within(cardOf("Catan")).getByText("3–4 players · 60–120 min")).toBeInTheDocument();
  });
});

describe("changing the name", () => {
  it("renames on this shortlist and saves the new name in the browser", async () => {
    const fake = startFakeServer({ shares: { abc: makeShareView({ games: [catan] }) } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });
    await screen.findByText("You:");

    await userEvent.click(screen.getByRole("button", { name: "Change" }));
    const input = screen.getByRole("textbox", { name: "Your name" });
    await userEvent.clear(input);
    await userEvent.type(input, "Samantha");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Your name" })).toHaveTextContent("Samantha"),
    );
    expect(fake.requestsTo("PATCH", "/api/share/abc/participant")[0]?.json).toEqual({
      name: "Samantha",
    });
    expect(storedParticipant()).toMatchObject({
      name: "Samantha",
      deviceToken: VALID_DEVICE_TOKEN,
    });
  });
});

describe("other phases and errors", () => {
  it("shows the name and 'Not open yet' for a draft, and no games", async () => {
    startFakeServer({
      shares: { abc: { status: "draft", name: "Friday game night" } },
    });
    renderApp("/s/abc", visitor());

    expect(await screen.findByRole("heading", { name: "Friday game night" })).toBeInTheDocument();
    expect(screen.getByText("Not open yet")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Games" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Your name" })).not.toBeInTheDocument();
  });

  it("shows every result of a past shortlist and no name form and no toggles", async () => {
    const fake = startFakeServer({
      shares: {
        abc: makeShareView({
          status: "past",
          games: [catan],
          participants: [{ id: "p9", name: "Robin", color: "blue" }],
          interests: [{ participant_id: "p9", bgg_id: 13 }],
        }),
      },
    });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });

    expect(await screen.findByText(/This event is over/)).toBeInTheDocument();

    expect(within(cardOf("Catan")).getByText("1 vote")).toBeInTheDocument();
    expect(screen.getByText("Robin")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Interested/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Your name" })).not.toBeInTheDocument();
    expect(fake.requestsTo("POST", "/api/share/abc/participant")).toHaveLength(0);
  });

  it("shows 'Shortlist not found' for an unknown link", async () => {
    startFakeServer({ shares: {} });
    renderApp("/s/unknown", visitor());

    expect(await screen.findByRole("heading", { name: "Shortlist not found" })).toBeInTheDocument();
  });

  it("shows a minimal header and no organizer navigation", async () => {
    startFakeServer({ shares: { abc: makeShareView() } });
    renderApp("/s/abc", visitor());

    await screen.findByRole("heading", { name: "Friday game night" });

    expect(screen.getByText("BG Shortlist")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Account" })).not.toBeInTheDocument();
  });

  it("shows the dates, the place and the note", async () => {
    startFakeServer({
      shares: {
        abc: makeShareView({
          location: "The cafe",
          note: "Bring snacks.",
          start_date: "2999-05-01",
          end_date: "2999-05-01",
        }),
      },
    });
    renderApp("/s/abc", visitor());

    expect(await screen.findByText(/The cafe/)).toHaveTextContent("Wed, May 1, 2999 · The cafe");
    expect(screen.getByText("Bring snacks.")).toBeInTheDocument();
  });
});

describe("sorting", () => {
  const sortable = () =>
    makeShareView({
      games: [
        makeShareGame(1, "Azul", { year_published: 2017, play_count: 5 }),
        makeShareGame(2, "Catan", { year_published: 1995, play_count: 0 }),
        makeShareGame(3, "Wingspan", { year_published: null, play_count: 2 }),
        makeShareGame(4, "Brass", { year_published: 2007, play_count: 9 }),
      ],
      participants: [
        { id: "a", name: "Ann", color: "red" },
        { id: "b", name: "Bo", color: "blue" },
      ],
      interests: [
        { participant_id: "a", bgg_id: 3 },
        { participant_id: "b", bgg_id: 3 },
        { participant_id: "a", bgg_id: 2 },
      ],
    });

  it("lists the games by votes, most first, and by name when the votes are equal", async () => {
    startFakeServer({ shares: { abc: sortable() } });
    renderApp("/s/abc", visitor());

    await screen.findByRole("list", { name: "Games" });

    expect(gameNames()).toEqual(["Wingspan", "Catan", "Azul", "Brass"]);
  });

  it("sorts by another sort, shows its value, and puts games with no value last", async () => {
    startFakeServer({ shares: { abc: sortable() } });
    const router = renderApp("/s/abc", visitor());
    await screen.findByRole("list", { name: "Games" });

    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "Year");

    await waitFor(() => expect(gameNames()).toEqual(["Catan", "Brass", "Azul", "Wingspan"]));
    expect(within(cardOf("Brass")).getByText("2007")).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({ sort: "year" });

    await userEvent.click(screen.getByRole("button", { name: /Ascending/ }));

    // The game with no year stays last in both directions.
    await waitFor(() => expect(gameNames()).toEqual(["Azul", "Brass", "Catan", "Wingspan"]));
    expect(router.state.location.search).toMatchObject({ sort: "year", dir: "desc" });
  });

  it("shows the value of a private sort of the organizer", async () => {
    startFakeServer({ shares: { abc: sortable() } });
    renderApp("/s/abc?sort=playCount&dir=desc", visitor());

    await screen.findByRole("list", { name: "Games" });

    expect(gameNames()).toEqual(["Brass", "Azul", "Wingspan", "Catan"]);
    expect(within(cardOf("Brass")).getByText("Play count: 9 plays")).toBeInTheDocument();
  });

  it("ignores a sort in the address that does not exist", async () => {
    startFakeServer({ shares: { abc: sortable() } });
    renderApp("/s/abc?sort=nonsense&dir=sideways", visitor());

    await screen.findByRole("list", { name: "Games" });

    expect(gameNames()).toEqual(["Wingspan", "Catan", "Azul", "Brass"]);
    expect(screen.getByLabelText("Sort by")).toHaveValue("votes");
  });
});

describe("steady order", () => {
  const withVotes = () =>
    makeShareView({
      games: [
        makeShareGame(1, "Azul", {}),
        makeShareGame(2, "Brass", {}),
        makeShareGame(3, "Catan", {}),
      ],
      participants: [{ id: "p9", name: "Robin", color: "blue" }],
      interests: [{ participant_id: "p9", bgg_id: 2 }],
    });

  it("updates the vote count of a marked game but does not move it", async () => {
    startFakeServer({ shares: { abc: withVotes() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });
    await screen.findByText("You:");
    expect(gameNames()).toEqual(["Brass", "Azul", "Catan"]);

    await userEvent.click(toggleOf("Catan"));
    await userEvent.click(toggleOf("Azul"));

    await waitFor(() => expect(within(cardOf("Azul")).getByText("1 vote")).toBeInTheDocument());
    expect(within(cardOf("Catan")).getByText("1 vote")).toBeInTheDocument();
    expect(gameNames()).toEqual(["Brass", "Azul", "Catan"]);
  });

  it("sorts again with the new counts when the person changes the sort", async () => {
    startFakeServer({ shares: { abc: withVotes() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });
    await screen.findByText("You:");
    await userEvent.click(toggleOf("Catan"));
    await waitFor(() => expect(within(cardOf("Catan")).getByText("1 vote")).toBeInTheDocument());
    expect(gameNames()).toEqual(["Brass", "Azul", "Catan"]);

    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "Name");
    await waitFor(() => expect(gameNames()).toEqual(["Azul", "Brass", "Catan"]));
    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "Votes");

    await waitFor(() => expect(gameNames()).toEqual(["Brass", "Catan", "Azul"]));
  });

  it("sorts again with the new counts when the person changes the direction", async () => {
    startFakeServer({ shares: { abc: withVotes() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });
    await screen.findByText("You:");
    await userEvent.click(toggleOf("Catan"));
    await waitFor(() => expect(within(cardOf("Catan")).getByText("1 vote")).toBeInTheDocument());
    expect(gameNames()).toEqual(["Brass", "Azul", "Catan"]);

    await userEvent.click(screen.getByRole("button", { name: /Descending/ }));

    await waitFor(() => expect(gameNames()).toEqual(["Azul", "Brass", "Catan"]));
  });

  it("does not move a game when another person votes in a later refetch", async () => {
    const fake = startFakeServer({ shares: { abc: withVotes() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });
    await screen.findByText("You:");
    expect(gameNames()).toEqual(["Brass", "Azul", "Catan"]);

    fake.changeShare("abc", {
      participants: [
        { id: "p9", name: "Robin", color: "blue" },
        { id: "p8", name: "Kim", color: "red" },
      ],
      interests: [
        { participant_id: "p9", bgg_id: 2 },
        { participant_id: "p8", bgg_id: 3 },
        { participant_id: "p9", bgg_id: 3 },
      ],
    });
    window.dispatchEvent(new Event("visibilitychange"));

    await waitFor(() => expect(within(cardOf("Catan")).getByText("2 votes")).toBeInTheDocument());
    expect(gameNames()).toEqual(["Brass", "Azul", "Catan"]);
  });

  it("shows a game that is new in a later refetch at the end", async () => {
    const fake = startFakeServer({ shares: { abc: withVotes() } });
    renderApp("/s/abc", visitor(), { localStorage: savedParticipant() });
    await screen.findByText("You:");

    fake.changeShare("abc", {
      games: [
        makeShareGame(1, "Azul", {}),
        makeShareGame(2, "Brass", {}),
        makeShareGame(3, "Catan", {}),
        makeShareGame(4, "Everdell", {}),
      ],
      interests: [
        { participant_id: "p9", bgg_id: 2 },
        { participant_id: "p9", bgg_id: 4 },
        { participant_id: "p8", bgg_id: 4 },
      ],
      participants: [
        { id: "p9", name: "Robin", color: "blue" },
        { id: "p8", name: "Kim", color: "red" },
      ],
    });
    window.dispatchEvent(new Event("visibilitychange"));

    await screen.findByRole("heading", { name: "Everdell" });
    expect(gameNames()).toEqual(["Brass", "Azul", "Catan", "Everdell"]);
  });
});

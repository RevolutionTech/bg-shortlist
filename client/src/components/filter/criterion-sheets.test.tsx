import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type FakeServerOptions, makeGame, startFakeServer } from "@/test/fake-server";
import { fakeAuth, renderApp } from "@/test/render-app";

afterEach(() => {
  vi.unstubAllGlobals();
});

const games = [makeGame(1, "Catan")];

function startServer(settings: FakeServerOptions = {}) {
  return startFakeServer({ games, ...settings });
}

/** Opens the editor and picks a criterion from the "Add criterion" list. */
async function openCriterionSheet(label: string) {
  renderApp("/", fakeAuth({ accessToken: "valid-token" }));
  await userEvent.click(await screen.findByRole("button", { name: /^Filter/ }));
  await userEvent.click(await screen.findByRole("button", { name: "Add to Main group" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Add criterion" }));
  await userEvent.click(await screen.findByRole("button", { name: label }));
  await screen.findByRole("heading", { name: `Add: ${label}` });
}

const confirm = () => screen.getByRole("button", { name: "Confirm" });

function lastCriterionSent(server: ReturnType<typeof startFakeServer>) {
  const body = server.requestsTo("POST", "/api/games/count").at(-1)?.json as {
    filter?: { root: { children: unknown[] } };
  };
  return body.filter?.root.children[0];
}

describe("year published", () => {
  it("explains a range that goes backwards, and keeps Confirm disabled until it is fixed", async () => {
    startServer();
    await openCriterionSheet("Year published");

    await userEvent.type(screen.getByLabelText("From year"), "2020");
    await userEvent.type(screen.getByLabelText("To year"), "2010");

    expect(screen.getByText("“From” must not be more than “to”.")).toBeInTheDocument();
    expect(confirm()).toBeDisabled();

    await userEvent.clear(screen.getByLabelText("To year"));
    await userEvent.type(screen.getByLabelText("To year"), "2024");

    expect(screen.queryByText("“From” must not be more than “to”.")).not.toBeInTheDocument();
    expect(confirm()).toBeEnabled();
  });

  it("refuses text that is not a whole number", async () => {
    startServer();
    await openCriterionSheet("Year published");

    await userEvent.type(screen.getByLabelText("From year"), "20x0");

    expect(screen.getByText("Enter a whole number.")).toBeInTheDocument();
    expect(confirm()).toBeDisabled();
  });

  it("adds the range to the filter", async () => {
    const server = startServer();
    await openCriterionSheet("Year published");
    await userEvent.type(screen.getByLabelText("From year"), "2010");
    await userEvent.type(screen.getByLabelText("To year"), "2020");

    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "yearPublished",
        match: { type: "between", from: 2010, to: 2020 },
      }),
    );
  });
});

describe("playing time", () => {
  it("fits within a number of minutes by default", async () => {
    const server = startServer();
    await openCriterionSheet("Playing time");
    expect(confirm()).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Minutes"), "45");
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "playingTime",
        match: { type: "fitsWithin", minutes: 45 },
      }),
    );
  });

  it("takes at least a number of minutes", async () => {
    const server = startServer();
    await openCriterionSheet("Playing time");

    await userEvent.click(screen.getByRole("radio", { name: "Takes at least X minutes" }));
    await userEvent.type(screen.getByLabelText("Minutes"), "20");
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "playingTime",
        match: { type: "atLeast", minutes: 20 },
      }),
    );
  });

  it("fits in a range of minutes", async () => {
    const server = startServer();
    await openCriterionSheet("Playing time");

    await userEvent.click(screen.getByRole("radio", { name: "Fits in a range" }));
    await userEvent.type(screen.getByLabelText("From minutes"), "30");
    await userEvent.type(screen.getByLabelText("To minutes"), "50");
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "playingTime",
        match: { type: "between", from: 30, to: 50 },
      }),
    );
  });

  it("shows an example that follows the chosen option and value", async () => {
    startServer();
    await openCriterionSheet("Playing time");

    await userEvent.type(screen.getByLabelText("Minutes"), "30");
    expect(
      screen.getByText("A game listed as 5–300 min does not fit in 30 min."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "Takes at least X minutes" }));
    expect(
      screen.getByText("A game listed as 30–90 min takes at least 30 min."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "Fits in a range" }));
    await userEvent.type(screen.getByLabelText("From minutes"), "30");
    await userEvent.type(screen.getByLabelText("To minutes"), "60");
    expect(
      screen.getByText("A game listed as 30–90 min does not fit: it can take more than 60 min."),
    ).toBeInTheDocument();
  });

  it("does not accept a negative number of minutes", async () => {
    startServer();
    await openCriterionSheet("Playing time");

    await userEvent.type(screen.getByLabelText("Minutes"), "-5");

    expect(screen.getByText("Enter a number of 0 or more.")).toBeInTheDocument();
    expect(confirm()).toBeDisabled();
  });
});

describe("play count", () => {
  it("sends only the count when no subfilter is on", async () => {
    const server = startServer({ options: { playLocations: ["Cafe", "Home"] } });
    await openCriterionSheet("Play count");
    await userEvent.type(await screen.findByLabelText("Plays"), "3");

    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toEqual({
        kind: "criterion",
        not: false,
        criterion: "playCount",
        match: { type: "atLeast", count: 3 },
      }),
    );
  });

  it("needs no number for Never played", async () => {
    startServer();
    await openCriterionSheet("Play count");

    await userEvent.click(await screen.findByRole("radio", { name: "Never played" }));

    expect(screen.queryByLabelText("Plays")).not.toBeInTheDocument();
    expect(confirm()).toBeEnabled();
  });

  it("sends the locations that the person picked", async () => {
    const server = startServer({ options: { playLocations: ["Cafe", "Home"] } });
    await openCriterionSheet("Play count");
    await userEvent.type(await screen.findByLabelText("Plays"), "1");

    await userEvent.click(screen.getByRole("checkbox", { name: "At some locations" }));
    expect(confirm()).toBeDisabled();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Home" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Cafe" }));
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "playCount",
        match: { type: "atLeast", count: 1 },
        location: { type: "isOneOf", values: ["Home", "Cafe"] },
      }),
    );
  });

  it("sends the dates, and accepts a date range with one end", async () => {
    const server = startServer();
    await openCriterionSheet("Play count");
    await userEvent.click(await screen.findByRole("radio", { name: "Played at least once" }));

    await userEvent.click(screen.getByRole("checkbox", { name: "On some dates" }));
    await userEvent.click(screen.getByRole("radio", { name: "Between dates" }));
    expect(confirm()).toBeDisabled();
    await userEvent.type(screen.getByLabelText("From date"), "2025-01-01");
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "playCount",
        playedOn: { from: "2025-01-01" },
      }),
    );
    expect(lastCriterionSent(server)).not.toHaveProperty("playedOn.to");
  });

  it("sends the last 30 days by default when dates are turned on", async () => {
    const server = startServer();
    await openCriterionSheet("Play count");
    await userEvent.click(await screen.findByRole("radio", { name: "Played at least once" }));

    await userEvent.click(screen.getByRole("checkbox", { name: "On some dates" }));
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "playCount",
        playedOn: { type: "last", days: 30 },
      }),
    );
  });

  it("sends a relative period that is chosen", async () => {
    const server = startServer();
    await openCriterionSheet("Play count");
    await userEvent.click(await screen.findByRole("radio", { name: "Played at least once" }));

    await userEvent.click(screen.getByRole("checkbox", { name: "On some dates" }));
    await userEvent.click(screen.getByRole("radio", { name: "Last 7 days" }));
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        playedOn: { type: "last", days: 7 },
      }),
    );
  });

  it("explains a date range that goes backwards, and keeps Confirm disabled", async () => {
    startServer();
    await openCriterionSheet("Play count");
    await userEvent.click(await screen.findByRole("radio", { name: "Played at least once" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "On some dates" }));
    await userEvent.click(screen.getByRole("radio", { name: "Between dates" }));

    await userEvent.type(screen.getByLabelText("From date"), "2025-03-01");
    await userEvent.type(screen.getByLabelText("To date"), "2025-02-01");

    expect(screen.getByText("“From” must not be after “to”.")).toBeInTheDocument();
    expect(confirm()).toBeDisabled();

    await userEvent.clear(screen.getByLabelText("To date"));
    await userEvent.type(screen.getByLabelText("To date"), "2025-04-01");

    expect(confirm()).toBeEnabled();
  });

  it("sends the number of players", async () => {
    const server = startServer();
    await openCriterionSheet("Play count");
    await userEvent.click(await screen.findByRole("radio", { name: "Played at least once" }));

    await userEvent.click(screen.getByRole("checkbox", { name: "With some players" }));
    expect(confirm()).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Players"), "4");
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "playCount",
        players: { type: "equals", players: 4 },
      }),
    );
  });

  it("sends a range of players", async () => {
    const server = startServer();
    await openCriterionSheet("Play count");
    await userEvent.click(await screen.findByRole("radio", { name: "Played at least once" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "With some players" }));

    const playersGroup = screen.getByRole("group", { name: "Players in the play" });
    await userEvent.click(within(playersGroup).getByRole("radio", { name: "Between" }));
    await userEvent.type(screen.getByLabelText("From players"), "3");
    await userEvent.type(screen.getByLabelText("To players"), "2");
    expect(confirm()).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("To players"));
    await userEvent.type(screen.getByLabelText("To players"), "5");
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        players: { type: "between", from: 3, to: 5 },
      }),
    );
  });

  it("drops a subfilter when the person turns it off", async () => {
    const server = startServer();
    await openCriterionSheet("Play count");
    await userEvent.click(await screen.findByRole("radio", { name: "Played at least once" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "With some players" }));
    await userEvent.type(screen.getByLabelText("Players"), "4");

    await userEvent.click(screen.getByRole("checkbox", { name: "With some players" }));
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toEqual({
        kind: "criterion",
        not: false,
        criterion: "playCount",
        match: { type: "played" },
      }),
    );
  });
});

describe("recommended player count", () => {
  it("excludes games without enough votes unless the organizer includes them", async () => {
    const server = startServer();
    await openCriterionSheet("Recommended player count");
    expect(screen.getByRole("radio", { name: "Exclude" })).toBeChecked();

    await userEvent.type(screen.getByLabelText("Players"), "4");
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "recommendedPlayerCount",
        players: 4,
        insufficientData: "exclude",
      }),
    );
  });

  it("sends Include when the organizer chooses it", async () => {
    const server = startServer();
    await openCriterionSheet("Recommended player count");
    await userEvent.type(screen.getByLabelText("Players"), "4");

    await userEvent.click(screen.getByRole("radio", { name: "Include" }));
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({ insufficientData: "include" }),
    );
  });

  it("needs at least one player", async () => {
    startServer();
    await openCriterionSheet("Recommended player count");

    await userEvent.type(screen.getByLabelText("Players"), "0");

    expect(screen.getByText("Enter a number of 1 or more.")).toBeInTheDocument();
    expect(confirm()).toBeDisabled();
  });
});

describe("families", () => {
  const families = [
    { id: 1, name: "Series: Pandemic" },
    { id: 2, name: "Series: Catan" },
    { id: 3, name: "Components: Miniatures" },
    { id: 4, name: "Lonely family" },
  ];

  it("groups families by the text before the first colon, and keeps the groups closed", async () => {
    startServer({ options: { families } });
    await openCriterionSheet("Families");

    const seriesGroup = await screen.findByRole("button", { name: /^Series/ });
    expect(seriesGroup).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: /^Components/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Other/ })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Series: Pandemic" })).not.toBeInTheDocument();

    await userEvent.click(seriesGroup);

    expect(screen.getByRole("checkbox", { name: "Series: Pandemic" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Series: Catan" })).toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: "Components: Miniatures" }),
    ).not.toBeInTheDocument();
  });

  it("filters the list as the organizer types and adds the chosen families", async () => {
    const server = startServer({ options: { families } });
    await openCriterionSheet("Families");

    await userEvent.type(await screen.findByRole("searchbox", { name: "Search families" }), "mini");
    await userEvent.click(screen.getByRole("checkbox", { name: "Components: Miniatures" }));
    expect(screen.queryByRole("checkbox", { name: "Series: Pandemic" })).not.toBeInTheDocument();
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "family",
        match: { type: "hasAnyOf", values: [3] },
      }),
    );
  });

  it("lists the chosen families at the top, also when their group is closed", async () => {
    startServer({ options: { families } });
    await openCriterionSheet("Families");
    await userEvent.click(await screen.findByRole("button", { name: /^Series/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Series: Catan" }));
    await userEvent.click(screen.getByRole("button", { name: /^Series/ }));

    const selected = screen.getByRole("list", { name: "Selected families" });
    expect(within(selected).getByText("Series: Catan")).toBeInTheDocument();
    await userEvent.click(within(selected).getByRole("button", { name: "Remove Series: Catan" }));
    expect(screen.queryByRole("list", { name: "Selected families" })).not.toBeInTheDocument();
  });
});

describe("tags", () => {
  const tags = ["Two-Player-Only", "Solo"];

  it("shows hyphens as spaces, finds tags by the spaced text, and keeps the raw tag in the filter", async () => {
    const server = startServer({ options: { tags } });
    await openCriterionSheet("Tags");

    expect(await screen.findByRole("checkbox", { name: "Two Player Only" })).toBeInTheDocument();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search tags" }), "two player");
    expect(screen.queryByRole("checkbox", { name: "Solo" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Two Player Only" }));
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "tags",
        match: { type: "hasAnyOf", values: ["Two-Player-Only"] },
      }),
    );
  });
});

describe("only values with results", () => {
  const mechanics = [
    { id: 1, name: "Dice Rolling" },
    { id: 2, name: "Worker Placement" },
    { id: 3, name: "Hand Management" },
  ];

  it("is off at first, and then lists only the values that have games, with a count", async () => {
    const server = startServer({
      options: { mechanics },
      availableValues: () => [
        { value: 1, gameCount: 12 },
        { value: 3, gameCount: 4 },
      ],
    });
    await openCriterionSheet("Mechanics");
    expect(await screen.findByRole("checkbox", { name: "Worker Placement" })).toBeInTheDocument();
    expect(server.requestsTo("POST", "/api/filter-options/available")).toHaveLength(0);

    await userEvent.click(screen.getByRole("switch", { name: "Only values with results" }));

    await waitFor(() =>
      expect(screen.queryByRole("checkbox", { name: "Worker Placement" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("checkbox", { name: "Dice Rolling" })).toBeInTheDocument();
    expect(screen.getByText("12 games")).toBeInTheDocument();
    expect(screen.getByText("4 games")).toBeInTheDocument();
  });

  it("asks for the games of the whole filter when the criterion is new", async () => {
    const server = startServer({ options: { mechanics }, availableValues: () => [] });
    renderApp("/", fakeAuth({ accessToken: "valid-token" }));
    await userEvent.click(await screen.findByRole("button", { name: "Collection status" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Owned" }));
    await userEvent.click(confirm());
    await userEvent.click(await screen.findByRole("button", { name: /^Filter/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Add to Main group" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Add criterion" }));
    await userEvent.click(await screen.findByRole("button", { name: "Mechanics" }));

    await userEvent.click(await screen.findByRole("switch", { name: "Only values with results" }));

    await waitFor(() =>
      expect(server.requestsTo("POST", "/api/filter-options/available")).not.toHaveLength(0),
    );
    const sent = server.requestsTo("POST", "/api/filter-options/available")[0]?.json as {
      option: string;
      filter: { root: { children: { criterion: string }[] } };
    };
    expect(sent.option).toBe("mechanic");
    expect(sent.filter.root.children.map((child) => child.criterion)).toEqual(["collectionStatus"]);
  });

  it("leaves out the edited criterion, so the organizer can see values to add", async () => {
    const server = startServer({
      options: { mechanics },
      availableValues: () => [{ value: 2, gameCount: 7 }],
    });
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
          {
            kind: "criterion",
            not: false,
            criterion: "mechanic",
            match: { type: "hasAnyOf", values: [1] },
          },
        ],
      },
    };
    renderApp(
      `/?filter=${encodeURIComponent(JSON.stringify(filter))}`,
      fakeAuth({ accessToken: "valid-token" }),
    );

    await userEvent.click(await screen.findByRole("button", { name: /^Edit Mechanic/ }));
    await userEvent.click(await screen.findByRole("switch", { name: "Only values with results" }));

    await waitFor(() =>
      expect(server.requestsTo("POST", "/api/filter-options/available")).not.toHaveLength(0),
    );
    const sent = server.requestsTo("POST", "/api/filter-options/available")[0]?.json as {
      filter: { root: { children: { criterion: string }[] } };
    };
    expect(sent.filter.root.children.map((child) => child.criterion)).toEqual(["collectionStatus"]);
    expect(await screen.findByText("7 games")).toBeInTheDocument();
    // The value that the criterion already has stays visible in the list of chosen values.
    expect(screen.getByRole("list", { name: "Selected mechanics" })).toHaveTextContent(
      "Dice Rolling",
    );
  });
});

const filterAddress = (criterionNode: object) =>
  `/?filter=${encodeURIComponent(
    JSON.stringify({
      version: 1,
      root: { kind: "group", operator: "and", not: false, children: [criterionNode] },
    }),
  )}`;

describe("categories", () => {
  const categories = [
    { id: 1, name: "Card Game" },
    { id: 2, name: "Economic" },
    { id: 3, name: "Wargame" },
  ];

  it("finds categories by search and adds them as any or all", async () => {
    const server = startServer({ options: { categories } });
    await openCriterionSheet("Categories");

    await userEvent.type(
      await screen.findByRole("searchbox", { name: "Search categories" }),
      "econ",
    );
    expect(screen.queryByRole("checkbox", { name: "Card Game" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Economic" }));
    await userEvent.click(screen.getByRole("radio", { name: "All of these categories" }));
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "category",
        match: { type: "hasAllOf", values: [2] },
      }),
    );
  });

  it("shows the values of a criterion when it is edited, and saves the change", async () => {
    const server = startServer({ options: { categories } });
    renderApp(
      filterAddress({
        kind: "criterion",
        not: false,
        criterion: "category",
        match: { type: "hasAllOf", values: [1] },
      }),
      fakeAuth({ accessToken: "valid-token" }),
    );

    await userEvent.click(await screen.findByRole("button", { name: "Edit Category: Card Game" }));
    expect(screen.getByRole("radio", { name: "All of these categories" })).toBeChecked();
    expect(await screen.findByRole("checkbox", { name: "Card Game" })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "Any of these categories" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Wargame" }));
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "category",
        match: { type: "hasAnyOf", values: [1, 3] },
      }),
    );
  });

  it("lists only the categories with results when asked", async () => {
    startServer({
      options: { categories },
      availableValues: ({ option }) => (option === "category" ? [{ value: 2, gameCount: 5 }] : []),
    });
    await openCriterionSheet("Categories");

    await userEvent.click(await screen.findByRole("switch", { name: "Only values with results" }));

    expect(await screen.findByText("5 games")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Economic" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Card Game" })).not.toBeInTheDocument();
  });
});

describe("primary publisher", () => {
  const publishers = [
    { id: 1, name: "Z-Man Games" },
    { id: 2, name: "KOSMOS" },
    { id: 3, name: "Stonemaier Games" },
  ];

  it("finds publishers by search and adds them, with no any or all choice", async () => {
    const server = startServer({ options: { publishers } });
    await openCriterionSheet("Primary publisher");

    await userEvent.type(
      await screen.findByRole("searchbox", { name: "Search publishers" }),
      "kos",
    );
    expect(screen.queryByRole("checkbox", { name: "Z-Man Games" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "KOSMOS" }));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "primaryPublisher",
        match: { type: "isOneOf", values: [2] },
      }),
    );
  });

  it("shows the values of a criterion when it is edited, and saves the change", async () => {
    const server = startServer({ options: { publishers } });
    renderApp(
      filterAddress({
        kind: "criterion",
        not: false,
        criterion: "primaryPublisher",
        match: { type: "isOneOf", values: [1] },
      }),
      fakeAuth({ accessToken: "valid-token" }),
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "Edit Primary publisher: Z-Man Games" }),
    );
    expect(await screen.findByRole("checkbox", { name: "Z-Man Games" })).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: "Stonemaier Games" }));
    await userEvent.click(confirm());

    await waitFor(() =>
      expect(lastCriterionSent(server)).toMatchObject({
        criterion: "primaryPublisher",
        match: { type: "isOneOf", values: [1, 3] },
      }),
    );
  });

  it("lists only the publishers with results when asked", async () => {
    startServer({
      options: { publishers },
      availableValues: ({ option }) =>
        option === "primaryPublisher" ? [{ value: 3, gameCount: 9 }] : [],
    });
    await openCriterionSheet("Primary publisher");

    await userEvent.click(await screen.findByRole("switch", { name: "Only values with results" }));

    expect(await screen.findByText("9 games")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Stonemaier Games" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "KOSMOS" })).not.toBeInTheDocument();
  });
});

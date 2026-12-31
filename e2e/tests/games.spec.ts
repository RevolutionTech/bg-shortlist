import { expect, test } from "@playwright/test";
import {
  createSavedFilterViaApi,
  openFilterEditor,
  organizerApi,
  readGameCount,
  resetOrganizerData,
  signIn,
} from "./helpers";

test.beforeEach(async ({ page, request }) => {
  await resetOrganizerData(request);
  await signIn(page);
});

test("a chip adds a criterion, and the count of games changes", async ({ page }) => {
  const allGames = await readGameCount(page);

  await page.getByRole("button", { name: "Collection status" }).click();
  await page.getByRole("checkbox", { name: "Owned", exact: true }).check();
  await page.getByRole("button", { name: "Confirm" }).click();

  await expect(page.getByRole("button", { name: "Edit Owned" })).toBeVisible();
  await expect.poll(() => readGameCount(page)).toBeLessThan(allGames);
  expect(await readGameCount(page)).toBeGreaterThan(0);
  await expect(page).toHaveURL(/filter=/);
});

test("a nested group with OR and NOT changes the count, and the summary says it in words", async ({
  page,
}) => {
  const allGames = await readGameCount(page);
  const editor = await openFilterEditor(page);

  await editor.getByRole("button", { name: "Add to Main group" }).click();
  await page.getByRole("menuitem", { name: "Add group" }).click();
  const group = editor.getByRole("region", { name: "Group 1" });
  await group.getByRole("button", { name: "OR in Group 1" }).click();

  await group.getByRole("button", { name: "Add to Group 1" }).click();
  await page.getByRole("menuitem", { name: "Add criterion" }).click();
  await page.getByRole("button", { name: "Game type" }).click();
  await page.getByRole("checkbox", { name: "Expansion" }).check();
  await page.getByRole("button", { name: "Confirm" }).click();

  await group.getByRole("button", { name: "Add to Group 1" }).click();
  await page.getByRole("menuitem", { name: "Add criterion" }).click();
  await page.getByRole("button", { name: "Year published" }).click();
  await page.getByRole("radio", { name: "After" }).check();
  await page.getByLabel("Year", { exact: true }).fill("2017");
  await page.getByRole("button", { name: "Confirm" }).click();

  await expect(editor.getByTestId("filter-summary")).toHaveText("(Expansion OR After 2017)");
  await expect(editor.getByText("3 games")).toBeVisible();

  await group.getByRole("button", { name: "NOT for Group 1" }).click();

  await expect(editor.getByTestId("filter-summary")).toHaveText("NOT (Expansion OR After 2017)");
  await expect(editor.getByText(`${allGames - 3} games`)).toBeVisible();
});

test("a saved filter can use another one, and cannot be deleted while it is used", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Collection status" }).click();
  await page.getByRole("checkbox", { name: "Owned", exact: true }).check();
  await page.getByRole("button", { name: "Confirm" }).click();
  const editor = await openFilterEditor(page);

  await editor.getByRole("button", { name: "Saved filters" }).click();
  await page.getByRole("menuitem", { name: "Save as…" }).click();
  await page.getByLabel("Name").fill("Owned games");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.getByText("Owned games")).toBeVisible();

  await editor.getByRole("button", { name: "Clear filter" }).click();
  await editor.getByRole("button", { name: "Add to Main group" }).click();
  await page.getByRole("menuitem", { name: "Add saved filter" }).click();
  await page.getByRole("button", { name: "Owned games" }).click();
  await editor.getByRole("button", { name: "Saved filters" }).click();
  await page.getByRole("menuitem", { name: "Save as…" }).click();
  await page.getByLabel("Name").fill("Owned, in a list");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.getByText("Owned, in a list")).toBeVisible();

  await editor.getByRole("button", { name: "Saved filters" }).click();
  await page.getByRole("menuitem", { name: "Open saved filter…" }).click();
  await page.getByRole("button", { name: "Owned games", exact: true }).click();
  await editor.getByRole("button", { name: "Saved filters" }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();

  const dialog = page.getByRole("dialog", { name: /Delete “Owned games”\?/ });
  await expect(dialog.getByText("Used by these saved filters")).toBeVisible();
  await expect(dialog.getByText("Owned, in a list")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete filter" })).toHaveCount(0);
});

test("a starred saved filter comes first, also after a reload", async ({ page, request }) => {
  const organizer = await organizerApi(request);
  const definition = {
    version: 1,
    root: { kind: "group", operator: "and", not: false, children: [] },
  };
  await createSavedFilterViaApi(organizer, "E2E alpha", definition);
  await createSavedFilterViaApi(organizer, "E2E zulu", definition);
  await page.reload();
  const editor = await openFilterEditor(page);

  await editor.getByRole("button", { name: "Saved filters" }).click();
  await page.getByRole("menuitem", { name: "Open saved filter…" }).click();
  const dialog = page.getByRole("dialog", { name: "Open a saved filter" });
  await dialog
    .getByRole("listitem")
    .filter({ hasText: "E2E zulu" })
    .getByRole("button", { name: "Add E2E zulu to favourites" })
    .click();
  await expect(dialog.getByRole("listitem").first()).toContainText("E2E zulu");
  await expect(
    dialog.getByRole("button", { name: "Remove E2E zulu from favourites" }),
  ).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  const reloadedEditor = await openFilterEditor(page);
  await reloadedEditor.getByRole("button", { name: "Saved filters" }).click();
  await page.getByRole("menuitem", { name: "Open saved filter…" }).click();
  const reloadedDialog = page.getByRole("dialog", { name: "Open a saved filter" });
  await expect(reloadedDialog.getByRole("listitem").first()).toContainText("E2E zulu");
  await expect(
    reloadedDialog.getByRole("button", { name: "Remove E2E zulu from favourites" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("sorts by year, shows the grid, and searches by an alternate name", async ({ page }) => {
  await page.getByLabel("Sort by").selectOption("year");
  await page.getByRole("button", { name: /Switch to descending/ }).click();
  await page.getByRole("button", { name: "Grid view" }).click();

  const games = page.getByRole("list", { name: "Games" });
  await expect(games.getByRole("listitem").first()).toContainText("Year 2020");
  await expect(page).toHaveURL(/sort=year/);
  await expect(page).toHaveURL(/dir=desc/);

  await page.getByRole("searchbox", { name: "Search games" }).fill("siedler");

  await expect(games.getByRole("listitem")).toHaveCount(1);
  await expect(games.getByRole("listitem").first()).toContainText("Catan");
  await expect(page.getByRole("status", { name: "Number of games" })).toHaveText("1 game");
});

test("the page does not scroll sideways", async ({ page }) => {
  await readGameCount(page);
  const editor = await openFilterEditor(page);
  await editor.getByRole("button", { name: "Add to Main group" }).click();
  await page.getByRole("menuitem", { name: "Add group" }).click();

  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    window: window.innerWidth,
    editor: document.querySelector("[role=dialog]")?.scrollWidth,
    editorBox: document.querySelector("[role=dialog]")?.clientWidth,
  }));

  expect(widths.page).toBeLessThanOrEqual(widths.window);
  expect(widths.editor).toBeLessThanOrEqual(widths.editorBox ?? 0);
});

test("the play count sheet with every subfilter does not scroll sideways", async ({ page }) => {
  await readGameCount(page);
  const editor = await openFilterEditor(page);
  await editor.getByRole("button", { name: "Add to Main group" }).click();
  await page.getByRole("menuitem", { name: "Add criterion" }).click();
  await page.getByRole("button", { name: "Play count", exact: true }).click();

  await page.getByRole("radio", { name: "Played at least once" }).click();
  await page.getByRole("checkbox", { name: "At some locations" }).click();
  await page.getByRole("checkbox", { name: "On some dates" }).click();
  await page.getByRole("checkbox", { name: "With some players" }).click();
  await page.getByRole("radio", { name: "Between dates" }).click();
  await page.getByLabel("From date").fill("2023-01-01");
  await page.getByLabel("To date").fill("2023-12-31");

  const widths = await page.evaluate(() => {
    const sheet = [...document.querySelectorAll("[role=dialog]")].at(-1);
    return {
      page: document.documentElement.scrollWidth,
      window: window.innerWidth,
      sheet: sheet?.scrollWidth,
      sheetBox: sheet?.clientWidth,
    };
  });
  expect(widths.page).toBeLessThanOrEqual(widths.window);
  expect(widths.sheet).toBeLessThanOrEqual(widths.sheetBox ?? 0);

  await page.getByLabel("Players", { exact: true }).fill("4");
  await expect(page.getByRole("button", { name: "Confirm" })).toBeDisabled();
});

test("a category criterion can be saved, reopened and edited", async ({ page }) => {
  await readGameCount(page);
  const editor = await openFilterEditor(page);
  await editor.getByRole("button", { name: "Add to Main group" }).click();
  await page.getByRole("menuitem", { name: "Add criterion" }).click();
  await page.getByRole("button", { name: "Categories", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search categories" }).fill("cards");
  await page.getByRole("checkbox", { name: "Test Category Cards" }).check();
  await page.getByRole("button", { name: "Confirm" }).click();

  await expect(editor.getByTestId("filter-summary")).toHaveText("Category: Test Category Cards");
  await expect(editor.getByText("2 games")).toBeVisible();

  await editor.getByRole("button", { name: "Saved filters" }).click();
  await page.getByRole("menuitem", { name: "Save as…" }).click();
  await page.getByLabel("Name").fill("Card category");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.getByText("Card category")).toBeVisible();

  await page.reload();
  const reloadedEditor = await openFilterEditor(page);
  await expect(reloadedEditor.getByTestId("filter-summary")).toHaveText(
    "Category: Test Category Cards",
  );
  await reloadedEditor.getByRole("button", { name: "Edit Category: Test Category Cards" }).click();
  await page.getByRole("checkbox", { name: "Test Category Animals" }).check();
  await page.getByRole("button", { name: "Confirm" }).click();

  await expect(reloadedEditor.getByTestId("filter-summary")).toHaveText(
    "Category: Test Category Cards or Test Category Animals",
  );
  await expect(reloadedEditor.getByText("3 games")).toBeVisible();
});

test("a primary publisher criterion can be saved, reopened and edited", async ({ page }) => {
  await readGameCount(page);
  const editor = await openFilterEditor(page);
  await editor.getByRole("button", { name: "Add to Main group" }).click();
  await page.getByRole("menuitem", { name: "Add criterion" }).click();
  await page.getByRole("button", { name: "Primary publisher", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search publishers" }).fill("zulu");
  await page.getByRole("checkbox", { name: "Test Publisher Zulu" }).check();
  await page.getByRole("button", { name: "Confirm" }).click();

  await expect(editor.getByTestId("filter-summary")).toHaveText(
    "Primary publisher: Test Publisher Zulu",
  );
  await expect(editor.getByText("2 games")).toBeVisible();

  await editor.getByRole("button", { name: "Saved filters" }).click();
  await page.getByRole("menuitem", { name: "Save as…" }).click();
  await page.getByLabel("Name").fill("Zulu games");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.getByText("Zulu games")).toBeVisible();

  await page.reload();
  const reloadedEditor = await openFilterEditor(page);
  await expect(reloadedEditor.getByTestId("filter-summary")).toHaveText(
    "Primary publisher: Test Publisher Zulu",
  );
  await reloadedEditor
    .getByRole("button", { name: "Edit Primary publisher: Test Publisher Zulu" })
    .click();
  await page.getByRole("checkbox", { name: "Test Publisher Alpha" }).check();
  await page.getByRole("button", { name: "Confirm" }).click();

  await expect(reloadedEditor.getByTestId("filter-summary")).toHaveText(
    "Primary publisher: Test Publisher Zulu or Test Publisher Alpha",
  );
  await expect(reloadedEditor.getByText("3 games")).toBeVisible();
});

import { expect, type Page, test } from "@playwright/test";
import {
  changeSavedFilterViaApi,
  createSavedFilterViaApi,
  createShortlistViaApi,
  joinViaApi,
  openShortlistViaApi,
  organizerApi,
  readGameCount,
  resetOrganizerData,
  signIn,
  yearFilter,
} from "./helpers";

test.beforeEach(async ({ page, request }) => {
  await resetOrganizerData(request);
  await signIn(page);
});

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

async function removeGame(page: Page, name: string) {
  if (isPhone(page)) {
    await page.getByRole("button", { name: `More actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Remove from shortlist" }).click();
  } else {
    await page.getByRole("button", { name: `Remove ${name}` }).click();
  }
}

test("creates a shortlist from a filter, changes the games, opens it, shares it, and deletes it", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Collection status" }).click();
  await page.getByRole("checkbox", { name: "Owned", exact: true }).check();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("button", { name: "Edit Owned" })).toBeVisible();
  const ownedCount = await readGameCount(page);

  await page.getByRole("button", { name: "Create shortlist" }).click();
  const createDialog = page.getByRole("dialog", { name: "Create shortlist" });
  await createDialog.getByLabel("Name").fill("E2E game night");
  await expect(createDialog.getByText(`It will copy ${ownedCount} games.`)).toBeVisible();
  await createDialog.getByRole("button", { name: "Create" }).click();

  await expect(page.getByRole("heading", { name: "E2E game night" })).toBeVisible();
  await expect(page.getByRole("heading", { name: `Games (${ownedCount})` })).toBeVisible();
  await expect(page.getByText("This is a draft.")).toBeVisible();

  await removeGame(page, "Catan");
  await expect(page.getByRole("heading", { name: `Games (${ownedCount - 1})` })).toBeVisible();
  await expect(page.getByText("Catan", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Add game" }).click();
  const addDialog = page.getByRole("dialog", { name: "Add a game" });
  await addDialog.getByLabel("Search games to add").fill("Year 2020");
  await addDialog.getByRole("button", { name: "Add Year 2020" }).click();
  await expect(addDialog.getByText("Added")).toBeVisible();
  await addDialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: `Games (${ownedCount})` })).toBeVisible();

  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByRole("button", { name: "Open shortlist" }).click();
  await expect(page.getByText("Open", { exact: true })).toBeVisible();
  await expect(page.getByText("This is a draft.")).toHaveCount(0);

  await page.getByRole("button", { name: "Share" }).click();
  const shareDialog = page.getByRole("dialog", { name: "Share" });
  await expect(shareDialog.getByLabel("Share link")).toHaveValue(/\/s\/[0-9a-f]{32}$/);
  await expect(shareDialog.getByRole("img", { name: "QR code of the share link" })).toBeVisible();
  await shareDialog.getByRole("button", { name: "Close" }).click();

  if (isPhone(page)) {
    await page.getByRole("button", { name: "More actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
  } else {
    await page.getByRole("button", { name: "Delete", exact: true }).click();
  }
  await page.getByRole("button", { name: "Delete shortlist" }).click();
  await expect(page).toHaveURL(/\/shortlists$/);
  await expect(page.getByText(/No shortlists yet/)).toBeVisible();
});

test("shows an update when the saved filter changes, previews it, and applies it", async ({
  page,
  request,
}) => {
  const organizer = await organizerApi(request);
  const filterId = await createSavedFilterViaApi(organizer, "E2E years", yearFilter(2015));
  const created = await createShortlistViaApi(organizer, "E2E update night", {
    savedFilterId: filterId,
  });
  await page.goto(`/shortlists/${created.id}`);
  await expect(page.getByRole("heading", { name: "E2E update night" })).toBeVisible();
  await expect(page.getByText("Year 2015", { exact: true })).toBeVisible();
  await expect(page.getByRole("status", { name: "Update available" })).toHaveCount(0);

  await changeSavedFilterViaApi(organizer, filterId, yearFilter(2020));
  await page.reload();

  const banner = page.getByRole("status", { name: "Update available" });
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: "Update from filter" }).click();
  const dialog = page.getByRole("dialog", { name: "Update from filter" });
  await expect(
    dialog.getByRole("region", { name: "Games to add" }).getByText("Year 2020"),
  ).toBeVisible();
  await expect(
    dialog.getByRole("region", { name: "Games to remove" }).getByText("Year 2015"),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Apply update" }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Year 2020", { exact: true })).toBeVisible();
  await expect(page.getByText("Year 2015", { exact: true })).toHaveCount(0);
  await expect(banner).toHaveCount(0);
});

test("removes the games with no thumbs up, and shows a game and the participant page", async ({
  page,
  request,
}) => {
  const organizer = await organizerApi(request);
  const created = await createShortlistViaApi(organizer, "E2E votes night", {
    filter: yearFilter(2010),
  });
  await openShortlistViaApi(organizer, created.id);
  await joinViaApi(request, created.shareToken, "Sam", [900101], [900102]);
  await page.goto(`/shortlists/${created.id}`);

  await page.getByRole("button", { name: "Remove games with no thumbs up" }).click();
  await page.getByRole("button", { name: "Remove games", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Games (1)" })).toBeVisible();

  // The whole row opens the details, because the name button covers it. `force` clicks at the
  // place of the text without the check that the text itself gets the click.
  await page.getByText("2–4 players · 30–60 min").click({ force: true });
  const details = page.getByRole("dialog", { name: "Type Base Game" });
  await expect(details.getByText("This game has no description.")).toBeVisible();
  await details.getByRole("button", { name: "Close" }).click();

  const newTab = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Open participant page" }).click();
  const participantPage = await newTab;
  await expect(participantPage.getByRole("heading", { name: "E2E votes night" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/shortlists/${created.id}$`));
  await participantPage.getByRole("button", { name: "Type Base Game", exact: true }).click();
  await expect(
    participantPage.getByRole("dialog").getByText("This game has no description."),
  ).toBeVisible();
});

test("the shortlist pages do not scroll sideways", async ({ page, request }) => {
  const organizer = await organizerApi(request);
  const created = await createShortlistViaApi(
    organizer,
    "A shortlist with a very long name that must wrap on a narrow phone screen",
    { filter: yearFilter(2010) },
  );
  await openShortlistViaApi(organizer, created.id);
  await joinViaApi(
    request,
    created.shareToken,
    "Bartholomew-Alexandria Longname",
    [900101],
    [900111],
  );
  await joinViaApi(request, created.shareToken, "Sam", [900101, 900111]);

  await page.goto("/shortlists");
  await expect(page.getByText("A shortlist with a very long name")).toBeVisible();
  const listWidths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    window: window.innerWidth,
  }));
  expect(listWidths.page).toBeLessThanOrEqual(listWidths.window);

  await page.goto(`/shortlists/${created.id}`);
  await expect(page.getByText("Bartholomew-Alexandria Longname").first()).toBeVisible();
  const detailWidths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    window: window.innerWidth,
  }));
  expect(detailWidths.page).toBeLessThanOrEqual(detailWidths.window);

  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("img", { name: "QR code of the share link" })).toBeVisible();
  const dialogWidths = await page.evaluate(() => ({
    dialog: document.querySelector("[role=dialog]")?.scrollWidth,
    box: document.querySelector("[role=dialog]")?.clientWidth,
  }));
  expect(dialogWidths.dialog).toBeLessThanOrEqual(dialogWidths.box ?? 0);
});

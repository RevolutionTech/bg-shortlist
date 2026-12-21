import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  addGameViaApi,
  createShortlistViaApi,
  makePastViaApi,
  openShortlistViaApi,
  organizerApi,
  resetOrganizerData,
  yearFilter,
} from "./helpers";

const CATAN = 13;
const AZUL = 230802;

test.beforeEach(async ({ request }) => {
  await resetOrganizerData(request);
});

/** Another visitor: a new browser context has its own local storage, so it is a new device. */
async function newVisitor(browser: Browser, page: Page) {
  const context = await browser.newContext({
    viewport: page.viewportSize() ?? undefined,
    hasTouch: true,
  });
  return { context, page: await context.newPage() };
}

async function createOpenShortlist(
  request: Parameters<typeof organizerApi>[0],
  name: string,
  options: { bggIds?: number[] } = {},
) {
  const organizer = await organizerApi(request);
  const shortlist = await createShortlistViaApi(organizer, name, {
    filter: yearFilter(2020),
  });
  for (const bggId of options.bggIds ?? [CATAN, AZUL]) {
    await addGameViaApi(organizer, shortlist.id, bggId);
  }
  await openShortlistViaApi(organizer, shortlist.id);
  return { ...shortlist, organizer };
}

async function joinWithName(page: Page, name: string) {
  await page.getByRole("textbox", { name: "Your name" }).fill(name);
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByRole("region", { name: "Your name" })).toContainText(`You:${name}`);
}

function card(page: Page, gameName: string) {
  return page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: gameName }) });
}

test("two people join, mark games, see each other's marks and a new name", async ({
  page,
  browser,
  request,
}) => {
  const shortlist = await createOpenShortlist(request, "E2E participants");

  await page.goto(`/s/${shortlist.shareToken}`);
  await expect(page.getByRole("heading", { name: "E2E participants" })).toBeVisible();
  await expect(page.getByText("BG Shortlist", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Interested in Catan" })).toBeDisabled();
  await joinWithName(page, "Ann");

  const catanToggle = page.getByRole("button", { name: "Interested in Catan" });
  const box = await catanToggle.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await catanToggle.click();
  await expect(catanToggle).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, "Catan").getByText("1 vote")).toBeVisible();

  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    window: window.innerWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.window);

  const second = await newVisitor(browser, page);
  await second.page.goto(`/s/${shortlist.shareToken}`);
  await expect(card(second.page, "Catan").getByText("1 vote")).toBeVisible();
  await expect(
    card(second.page, "Catan").getByRole("list", { name: "Voters for Catan" }),
  ).toContainText("Ann");
  await joinWithName(second.page, "Bo");
  await second.page.getByRole("button", { name: "Interested in Catan" }).click();
  await expect(card(second.page, "Catan").getByText("2 votes")).toBeVisible();

  await page.getByRole("button", { name: "Change" }).click();
  await page.getByRole("textbox", { name: "Your name" }).fill("Anna");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("region", { name: "Your name" })).toContainText("You:Anna");

  await second.page.reload();
  await expect(
    card(second.page, "Catan").getByRole("list", { name: "Voters for Catan" }),
  ).toContainText("Anna");
  await expect(card(second.page, "Catan").getByText("2 votes")).toBeVisible();
  // The second visitor is back without typing a name: the browser remembers it.
  await expect(second.page.getByRole("region", { name: "Your name" })).toContainText("You:Bo");

  await page.reload();
  await expect(page.getByRole("button", { name: "Interested in Catan" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await second.context.close();
});

test("keeps the order after a mark and sorts again when the sort changes", async ({
  page,
  request,
}) => {
  const shortlist = await createOpenShortlist(request, "E2E sorting");
  await page.goto(`/s/${shortlist.shareToken}`);
  await joinWithName(page, "Ann");
  await page.getByRole("button", { name: "Interested in Catan" }).click();
  await expect(card(page, "Catan").getByText("1 vote")).toBeVisible();

  const names = () =>
    page.getByRole("list", { name: "Games" }).getByRole("heading").allTextContents();
  await expect.poll(names).toEqual(["Azul", "Catan", "Year 2020"]);

  await page.getByLabel("Sort by").selectOption("name");
  await expect(page).toHaveURL(/sort=name/);
  await expect.poll(names).toEqual(["Azul", "Catan", "Year 2020"]);

  await page.getByLabel("Sort by").selectOption("votes");
  await expect.poll(names).toEqual(["Catan", "Azul", "Year 2020"]);
});

test("shows 'Not open yet' for a draft", async ({ page, request }) => {
  const organizer = await organizerApi(request);
  const shortlist = await createShortlistViaApi(organizer, "E2E draft", {
    filter: yearFilter(2020),
  });

  await page.goto(`/s/${shortlist.shareToken}`);

  await expect(page.getByRole("heading", { name: "E2E draft" })).toBeVisible();
  await expect(page.getByText("Not open yet")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Your name" })).toHaveCount(0);
});

test("shows the results of a past shortlist and no way to change them", async ({
  page,
  request,
}) => {
  const shortlist = await createOpenShortlist(request, "E2E past");
  await page.goto(`/s/${shortlist.shareToken}`);
  await joinWithName(page, "Ann");
  await page.getByRole("button", { name: "Interested in Catan" }).click();
  await expect(card(page, "Catan").getByText("1 vote")).toBeVisible();
  await makePastViaApi(shortlist.organizer, shortlist.id);

  await page.reload();

  await expect(page.getByText(/This event is over/)).toBeVisible();
  await expect(card(page, "Catan").getByText("1 vote")).toBeVisible();
  await expect(card(page, "Catan").getByRole("list", { name: "Voters for Catan" })).toContainText(
    "Ann",
  );
  await expect(page.getByRole("button", { name: /Interested in/ })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Your name" })).toHaveCount(0);
});

test("shows 'Shortlist not found' for an unknown link", async ({ page }) => {
  await page.goto("/s/doesnotexist");

  await expect(page.getByRole("heading", { name: "Shortlist not found" })).toBeVisible();
});

test("keeps the same name and color on a second shortlist of the same browser", async ({
  page,
  request,
}) => {
  const first = await createOpenShortlist(request, "E2E first", { bggIds: [CATAN] });
  const second = await createOpenShortlist(request, "E2E second", { bggIds: [CATAN] });
  const dotClass = (target: Page) =>
    target
      .getByRole("region", { name: "Your name" })
      .locator("span[aria-hidden='true']")
      .first()
      .getAttribute("class");

  await page.goto(`/s/${first.shareToken}`);
  await joinWithName(page, "Ann");
  const firstColor = await dotClass(page);

  await page.goto(`/s/${second.shareToken}`);

  // No name form: the browser joins at once with the saved name.
  await expect(page.getByRole("region", { name: "Your name" })).toContainText("You:Ann");
  expect(await dotClass(page)).toBe(firstColor);
});

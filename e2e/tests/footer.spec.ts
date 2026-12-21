import { expect, test } from "@playwright/test";
import {
  createShortlistViaApi,
  openShortlistViaApi,
  organizerApi,
  resetOrganizerData,
  signIn,
  yearFilter,
} from "./helpers";

// The logo file is added to client/public separately, so these tests check the link and the image
// element, not how the image looks.
async function expectLinkToBgg(page: import("@playwright/test").Page) {
  const link = page.getByRole("link", { name: "Powered by BGG" });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "https://boardgamegeek.com");
  await expect(link.locator("img")).toHaveAttribute("src", "/powered-by-bgg.svg");
}

test.beforeEach(async ({ request }) => {
  await resetOrganizerData(request);
});

test("the sign-in page links to BoardGameGeek", async ({ page }) => {
  await page.goto("/sign-in");

  await expectLinkToBgg(page);
});

test("the games page links to BoardGameGeek", async ({ page }) => {
  await signIn(page);

  await expectLinkToBgg(page);
});

test("the participant page links to BoardGameGeek", async ({ page, request }) => {
  const organizer = await organizerApi(request);
  const shortlist = await createShortlistViaApi(organizer, "E2E footer", {
    filter: yearFilter(2020),
  });
  await openShortlistViaApi(organizer, shortlist.id);

  await page.goto(`/s/${shortlist.shareToken}`);

  await expect(page.getByRole("heading", { name: "E2E footer" })).toBeVisible();
  await expectLinkToBgg(page);
});

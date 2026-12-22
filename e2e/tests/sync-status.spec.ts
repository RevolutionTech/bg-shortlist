import { expect, test } from "@playwright/test";
import { resetOrganizerData, signIn } from "./helpers";

// The fixture data has three jobs. "plays" failed after its last success, "tags" failed before
// its last success, and "collection" never failed.
test.beforeEach(async ({ page, request }) => {
  await resetOrganizerData(request);
  await signIn(page);
});

test("warns on the account button, shows the last sync, and lists each job", async ({ page }) => {
  await page.getByRole("button", { name: "Account, a sync failed" }).click();
  await expect(page.getByText(/Data synced .+ ago/)).toBeVisible();

  await page.getByRole("menuitem", { name: /Sync status/ }).click();

  const dialog = page.getByRole("dialog", { name: "Sync status" });
  const jobs = dialog.getByRole("listitem");
  await expect(jobs).toHaveCount(3);
  const collection = jobs.filter({ hasText: "collection" });
  await expect(collection.getByText(/Last success: .+ ago/)).toBeVisible();
  await expect(collection.getByText(/Failed/)).toHaveCount(0);
  await expect(jobs.filter({ hasText: "plays" }).getByText(/BGG answered 429/)).toBeVisible();
  await expect(jobs.filter({ hasText: "tags" }).getByText(/Failed/)).toHaveCount(0);

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

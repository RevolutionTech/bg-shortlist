import { expect, test } from "@playwright/test";
import { resetOrganizerData, signIn } from "./helpers";

test.beforeEach(async ({ page, request }) => {
  await resetOrganizerData(request);
  await signIn(page);
});

test("picks a game from the current search, picks again, and closes", async ({ page }) => {
  await page.goto("/?q=Azul");
  await expect(page.getByRole("status", { name: "Number of games" })).toHaveText("1 game");

  await page.getByRole("button", { name: "Random game" }).click();

  const dialog = page.getByRole("dialog", { name: "Random game" });
  await expect(dialog.getByText("Azul", { exact: true })).toBeVisible();
  await expect(dialog.getByText("2017 · 2–4 players · 30–45 min")).toBeVisible();

  await dialog.getByRole("button", { name: "Pick again" }).click();
  await expect(dialog.getByText("Azul", { exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("picks a game from the whole list when nothing is filtered", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status", { name: "Number of games" })).toHaveText(/^\d+ games$/);

  await page.getByRole("button", { name: "Random game" }).click();

  const dialog = page.getByRole("dialog", { name: "Random game" });
  await expect(dialog.getByRole("img")).toBeVisible();
  await dialog.getByRole("button", { name: "Pick again" }).click();
  await expect(dialog.getByRole("img")).toBeVisible();
});

test("is disabled when no game matches", async ({ page }) => {
  await page.goto("/?q=zzzzzz");
  await expect(page.getByRole("status", { name: "Number of games" })).toHaveText("0 games");

  await expect(page.getByRole("button", { name: "Random game" })).toBeDisabled();
});

test("fits the screen: the button and the dialog stay inside the viewport", async ({ page }) => {
  await page.goto("/?q=Azul");
  await expect(page.getByRole("status", { name: "Number of games" })).toHaveText("1 game");
  const viewportWidth = page.viewportSize()?.width ?? 0;

  const button = page.getByRole("button", { name: "Random game" });
  const buttonBox = await button.boundingBox();
  expect((buttonBox?.x ?? 0) + (buttonBox?.width ?? 0)).toBeLessThanOrEqual(viewportWidth);

  await button.click();
  const dialogBox = await page.getByRole("dialog", { name: "Random game" }).boundingBox();
  expect(dialogBox?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((dialogBox?.x ?? 0) + (dialogBox?.width ?? 0)).toBeLessThanOrEqual(viewportWidth);
});

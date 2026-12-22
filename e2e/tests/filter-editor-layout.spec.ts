import { expect, type Locator, test } from "@playwright/test";
import { openFilterEditor, resetOrganizerData, signIn } from "./helpers";

const criterion = (values: string[]) => ({
  kind: "criterion",
  not: false,
  criterion: "collectionStatus",
  match: { type: "isOneOf", values },
});

function nestedGroups(depth: number): unknown {
  const children: unknown[] = [criterion(["own"])];
  if (depth > 1) children.push(nestedGroups(depth - 1));
  children.push(criterion(["wishlist"]));
  return { kind: "group", operator: "or", not: false, children };
}

const definition = {
  version: 1,
  root: { kind: "group", operator: "and", not: false, children: [nestedGroups(4)] },
};

async function verticalCenter(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("The element has no box.");
  return box.y + box.height / 2;
}

test.beforeEach(async ({ page, request }, testInfo) => {
  test.skip(!testInfo.project.name.endsWith("-phone"), "The phone layout is the one under test.");
  await resetOrganizerData(request);
  await signIn(page);
});

test("in groups 4 levels deep, every control stays on the line of its label", async ({ page }) => {
  await page.goto(`/?filter=${encodeURIComponent(JSON.stringify(definition))}`);
  const editor = await openFilterEditor(page);
  await expect(editor.getByRole("region", { name: "Group 1.1.1.1" })).toBeVisible();

  const headings = editor.locator("section > div:first-child");
  const rows = editor.locator("li.flex.items-center");
  expect(await headings.count()).toBe(5);
  expect(await rows.count()).toBe(8);

  for (const line of [...(await headings.all()), ...(await rows.all())]) {
    const label = line.locator("h3, button[aria-label^='Edit '], span.flex-1").first();
    const labelCenter = await verticalCenter(label);
    for (const button of await line.getByRole("button").all()) {
      expect(Math.abs((await verticalCenter(button)) - labelCenter)).toBeLessThanOrEqual(4);
    }
  }

  const scroller = editor.locator("div.overflow-y-auto");
  const sizes = await scroller.evaluate((element) => ({
    scroll: element.scrollWidth,
    client: element.clientWidth,
  }));
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.client);
});

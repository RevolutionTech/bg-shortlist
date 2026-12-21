import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createOrganizerClient, type OrganizerClient } from "./organizer-client";
import { createTestContext, type TestContext } from "./test-context";

let context: TestContext;
let organizer: OrganizerClient;

beforeAll(async () => {
  context = await createTestContext();
  organizer = createOrganizerClient(context);
});
afterAll(async () => {
  await context.close();
});
beforeEach(async () => {
  await organizer.put("/api/settings/chips", {
    criteria: ["collectionStatus", "recommendedPlayerCount", "playingTime"],
  });
});

describe("chip settings", () => {
  it("starts with collection status, recommended player count and playing time", async () => {
    const response = await organizer.get("/api/settings/chips");
    expect(await organizer.readJson(response)).toEqual({
      criteria: ["collectionStatus", "recommendedPlayerCount", "playingTime"],
    });
  });

  it("keeps the chips that the organizer chooses, in order", async () => {
    const saved = await organizer.put("/api/settings/chips", {
      criteria: ["tags", "mechanic"],
    });
    expect(saved.status).toBe(200);
    const response = await organizer.get("/api/settings/chips");
    expect(await organizer.readJson(response)).toEqual({ criteria: ["tags", "mechanic"] });
  });

  it("allows no chips at all", async () => {
    await organizer.put("/api/settings/chips", { criteria: [] });
    const response = await organizer.get("/api/settings/chips");
    expect(await organizer.readJson(response)).toEqual({ criteria: [] });
  });

  it("refuses an unknown criterion", async () => {
    const response = await organizer.put("/api/settings/chips", { criteria: ["color"] });
    expect(response.status).toBe(400);
  });

  it("refuses the same criterion twice", async () => {
    const response = await organizer.put("/api/settings/chips", {
      criteria: ["tags", "tags"],
    });
    expect(response.status).toBe(400);
  });

  it("refuses a request without a token", async () => {
    expect((await context.request("/api/settings/chips")).status).toBe(401);
  });
});

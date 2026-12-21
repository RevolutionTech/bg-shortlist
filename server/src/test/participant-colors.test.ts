import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PARTICIPANT_COLORS } from "../db/palette";
import { participants } from "../db/schema";
import { createTestContext, newDeviceToken, type TestContext } from "./test-context";

let context: TestContext;

beforeAll(async () => {
  context = await createTestContext();
});
afterAll(async () => {
  await context.close();
});
beforeEach(async () => {
  await context.clearShortlistData();
});

async function join(shareToken: string, name: string, deviceToken = newDeviceToken()) {
  const response = await context.request(`/api/shortlists/${shareToken}/participant`, {
    method: "POST",
    deviceToken,
    body: { name },
  });
  expect(response.status).toBe(200);
  return (await response.json()) as { id: string; name: string; color: string };
}

function countByColor(colors: string[]) {
  const counts = new Map<string, number>();
  for (const color of colors) counts.set(color, (counts.get(color) ?? 0) + 1);
  return counts;
}

describe("participant colors", () => {
  it("gives 12 participants 12 different colors, all from the palette", async () => {
    const shortlist = await context.seedShortlist();
    const colors: string[] = [];
    for (let number = 1; number <= 12; number++) {
      colors.push((await join(shortlist.shareToken, `Player ${number}`)).color);
    }
    expect([...colors].sort()).toEqual([...PARTICIPANT_COLORS].sort());
  });

  it("repeats a color that was used once for the 13th participant, and no color a third time", async () => {
    const shortlist = await context.seedShortlist();
    const colors: string[] = [];
    for (let number = 1; number <= 13; number++) {
      colors.push((await join(shortlist.shareToken, `Player ${number}`)).color);
    }
    const counts = countByColor(colors);
    expect(counts.size).toBe(12);
    expect([...counts.values()].sort()).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2]);
  });

  it("gives a participant a different color than a participant with the same name, even when that color is the least used", async () => {
    const shortlist = await context.seedShortlist();
    // Red is the least used color. Every other color is used twice.
    await context.seedParticipant(shortlist.id, { name: "Alex", color: "red" });
    for (const color of PARTICIPANT_COLORS.filter((color) => color !== "red")) {
      await context.seedParticipant(shortlist.id, { name: `Other ${color} 1`, color });
      await context.seedParticipant(shortlist.id, { name: `Other ${color} 2`, color });
    }

    const second = await join(shortlist.shareToken, "Alex");

    expect(second.color).not.toBe("red");
  });

  it("treats names that differ only by case and spaces as the same name", async () => {
    const shortlist = await context.seedShortlist();
    await context.seedParticipant(shortlist.id, { name: "Alex", color: "red" });
    for (const color of PARTICIPANT_COLORS.filter((color) => color !== "red")) {
      await context.seedParticipant(shortlist.id, { name: `Other ${color} 1`, color });
      await context.seedParticipant(shortlist.id, { name: `Other ${color} 2`, color });
    }

    const second = await join(shortlist.shareToken, "  alex ");

    expect(second.color).not.toBe("red");
    expect(second.name).toBe("alex");
  });

  it("still joins the 13th person with the same name, because every color is taken", async () => {
    const shortlist = await context.seedShortlist();
    for (const color of PARTICIPANT_COLORS) {
      await context.seedParticipant(shortlist.id, { name: "Alex", color });
    }

    const thirteenth = await join(shortlist.shareToken, "Alex");

    expect(PARTICIPANT_COLORS).toContain(thirteenth.color);
  });

  it("returns the same participant when one device joins twice", async () => {
    const shortlist = await context.seedShortlist();
    const deviceToken = newDeviceToken();

    const first = await join(shortlist.shareToken, "Sam", deviceToken);
    const second = await join(shortlist.shareToken, "A different name", deviceToken);

    expect(second).toEqual(first);
    expect(await context.db.select().from(participants)).toHaveLength(1);
  });

  it("counts colors for each shortlist on its own", async () => {
    const first = await context.seedShortlist();
    const second = await context.seedShortlist();
    for (let number = 1; number <= 12; number++) {
      await join(first.shareToken, `Player ${number}`);
    }

    const colors: string[] = [];
    for (let number = 1; number <= 12; number++) {
      colors.push((await join(second.shareToken, `Player ${number}`)).color);
    }

    expect([...colors].sort()).toEqual([...PARTICIPANT_COLORS].sort());
  });
});

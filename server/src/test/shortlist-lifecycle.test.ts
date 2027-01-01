import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asOrganizer } from "../db/roles";
import { participants, savedFilters, shortlistGames, shortlists, votes } from "../db/schema";
import {
  CARCASSONNE,
  CATAN,
  createTestContext,
  LONG_PAST_DATE,
  type TestContext,
} from "./test-context";

const ORGANIZER_CLAIMS = { sub: "11111111-1111-4111-8111-111111111111", role: "authenticated" };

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

describe("deleting a shortlist", () => {
  const states = [
    { label: "Open", seed: {} },
    { label: "Past", seed: { endDate: LONG_PAST_DATE } },
  ];

  for (const { label, seed } of states) {
    it(`removes a ${label} shortlist with its games, participants and votes`, async () => {
      const shortlist = await context.seedShortlist({
        ...seed,
        games: [{ bggId: CATAN }, { bggId: CARCASSONNE }],
      });
      const participant = await context.seedParticipant(shortlist.id, {
        name: "Sam",
        color: "red",
      });
      await context.seedVote(participant.id, CATAN);
      const survivor = await context.seedShortlist({ games: [{ bggId: CATAN }] });

      await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
        tx.execute(sql`delete from bg_shortlist.shortlists where id = ${shortlist.id}`),
      );

      expect((await context.db.select().from(shortlists)).map((row) => row.id)).toEqual([
        survivor.id,
      ]);
      expect(await context.db.select().from(participants)).toHaveLength(0);
      expect(await context.db.select().from(votes)).toHaveLength(0);
      expect(
        (await context.db.select().from(shortlistGames)).map((row) => row.shortlistId),
      ).toEqual([survivor.id]);
    });
  }

  it("keeps the shortlist when its saved filter is deleted, and forgets the filter", async () => {
    const [filter] = await context.db
      .insert(savedFilters)
      .values({ name: "Short games", definition: {} })
      .returning();
    const shortlist = await context.seedShortlist();
    await context.db
      .update(shortlists)
      .set({ sourceFilterId: filter?.id })
      .where(eq(shortlists.id, shortlist.id));

    await context.db.delete(savedFilters).where(eq(savedFilters.id, filter?.id ?? ""));

    const [row] = await context.db.select().from(shortlists).where(eq(shortlists.id, shortlist.id));
    expect(row?.sourceFilterId).toBeNull();
  });
});

describe("share tokens", () => {
  it("are different for each shortlist and cannot be guessed from a short list of digits", async () => {
    const first = await context.seedShortlist();
    const second = await context.seedShortlist();

    expect(first.shareToken).not.toBe(second.shareToken);
    expect(first.shareToken).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("saved filters", () => {
  it("change definition_updated_at only when the definition changes", async () => {
    const [filter] = await context.db
      .insert(savedFilters)
      .values({ name: "Short games", definition: { maxMinutes: 30 } })
      .returning();
    const original = filter?.definitionUpdatedAt;

    await context.db
      .update(savedFilters)
      .set({ name: "Quick games" })
      .where(eq(savedFilters.id, filter?.id ?? ""));
    const [renamed] = await context.db.select().from(savedFilters);
    expect(renamed?.definitionUpdatedAt).toEqual(original);

    await context.db
      .update(savedFilters)
      .set({ definition: { maxMinutes: 45 } })
      .where(eq(savedFilters.id, filter?.id ?? ""));
    const [redefined] = await context.db.select().from(savedFilters);
    expect(redefined?.definitionUpdatedAt.getTime()).toBeGreaterThan(original?.getTime() ?? 0);
  });
});

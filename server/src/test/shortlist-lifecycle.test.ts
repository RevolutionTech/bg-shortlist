import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asOrganizer } from "../db/roles";
import { interests, participants, savedFilters, shortlistGames, shortlists } from "../db/schema";
import { CHECK_VIOLATION, postgresErrorCodeOf } from "./postgres-error";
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

async function readStatus(shortlistId: string) {
  const [row] = await context.db
    .select({ status: shortlists.status })
    .from(shortlists)
    .where(eq(shortlists.id, shortlistId));
  return row?.status;
}

describe("shortlist status", () => {
  it("refuses to take an Open shortlist back to Draft", async () => {
    const shortlist = await context.seedShortlist({ status: "open" });

    const code = await postgresErrorCodeOf(() =>
      asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
        tx.execute(
          sql`update bg_shortlist.shortlists set status = 'draft' where id = ${shortlist.id}`,
        ),
      ),
    );

    expect(code).toBe(CHECK_VIOLATION);
    expect(await readStatus(shortlist.id)).toBe("open");
  });

  it("refuses to take a Past shortlist back to Draft", async () => {
    const shortlist = await context.seedShortlist({ status: "open", endDate: LONG_PAST_DATE });

    const code = await postgresErrorCodeOf(() =>
      context.db.update(shortlists).set({ status: "draft" }).where(eq(shortlists.id, shortlist.id)),
    );

    expect(code).toBe(CHECK_VIOLATION);
  });

  it("lets a Draft shortlist open", async () => {
    const shortlist = await context.seedShortlist({ status: "draft" });

    await context.db
      .update(shortlists)
      .set({ status: "open" })
      .where(eq(shortlists.id, shortlist.id));

    expect(await readStatus(shortlist.id)).toBe("open");
  });

  it("lets an Open shortlist keep its status while other columns change", async () => {
    const shortlist = await context.seedShortlist({ status: "open" });

    await context.db
      .update(shortlists)
      .set({ name: "Renamed", status: "open" })
      .where(eq(shortlists.id, shortlist.id));

    expect(await readStatus(shortlist.id)).toBe("open");
  });
});

describe("deleting a shortlist", () => {
  const states = [
    { label: "Draft", seed: { status: "draft" as const } },
    { label: "Open", seed: { status: "open" as const } },
    { label: "Past", seed: { status: "open" as const, endDate: LONG_PAST_DATE } },
  ];

  for (const { label, seed } of states) {
    it(`removes a ${label} shortlist with its games, participants and interests`, async () => {
      const shortlist = await context.seedShortlist({
        ...seed,
        games: [{ bggId: CATAN }, { bggId: CARCASSONNE }],
      });
      const participant = await context.seedParticipant(shortlist.id, {
        name: "Sam",
        color: "red",
      });
      await context.seedInterest(participant.id, CATAN);
      const survivor = await context.seedShortlist({ games: [{ bggId: CATAN }] });

      await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
        tx.execute(sql`delete from bg_shortlist.shortlists where id = ${shortlist.id}`),
      );

      expect((await context.db.select().from(shortlists)).map((row) => row.id)).toEqual([
        survivor.id,
      ]);
      expect(await context.db.select().from(participants)).toHaveLength(0);
      expect(await context.db.select().from(interests)).toHaveLength(0);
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

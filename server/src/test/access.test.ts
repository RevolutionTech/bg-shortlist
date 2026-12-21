import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asAnon, asOrganizer } from "../db/roles";
import { PERMISSION_DENIED, postgresErrorCodeOf } from "./postgres-error";
import { createTestContext, OTHER_USER_ID, type TestContext } from "./test-context";

const ORGANIZER_CLAIMS = { sub: "11111111-1111-4111-8111-111111111111", role: "authenticated" };

const APP_TABLES = [
  "settings",
  "saved_filters",
  "filter_references",
  "shortlists",
  "shortlist_games",
  "participants",
  "interests",
] as const;

const BGG_TABLES = ["games", "game_names", "collection_items", "users"] as const;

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

describe("the anon role", () => {
  for (const table of APP_TABLES) {
    it(`cannot select from bg_shortlist.${table}`, async () => {
      const code = await postgresErrorCodeOf(() =>
        asAnon(context.db, (tx) => tx.execute(sql.raw(`select * from bg_shortlist.${table}`))),
      );
      expect(code).toBe(PERMISSION_DENIED);
    });

    it(`cannot insert into bg_shortlist.${table}`, async () => {
      const code = await postgresErrorCodeOf(() =>
        asAnon(context.db, (tx) =>
          tx.execute(sql.raw(`insert into bg_shortlist.${table} default values`)),
        ),
      );
      expect(code).toBe(PERMISSION_DENIED);
    });
  }

  for (const table of BGG_TABLES) {
    it(`cannot select from bgg.${table}`, async () => {
      const code = await postgresErrorCodeOf(() =>
        asAnon(context.db, (tx) => tx.execute(sql.raw(`select * from bgg.${table}`))),
      );
      expect(code).toBe(PERMISSION_DENIED);
    });
  }

  it("cannot call the internal phase function", async () => {
    const code = await postgresErrorCodeOf(() =>
      asAnon(context.db, (tx) =>
        tx.execute(sql`select bg_shortlist.shortlist_phase('draft', current_date)`),
      ),
    );
    expect(code).toBe(PERMISSION_DENIED);
  });

  it("can call the participant functions", async () => {
    const rows = await asAnon(context.db, (tx) =>
      tx.execute(sql`select bg_shortlist_api.get_shortlist('unknown-token') as result`),
    );
    expect(rows[0]?.result).toBeNull();
  });
});

describe("participant functions", () => {
  it("are not executable by PUBLIC, only by anon and authenticated", async () => {
    const rows = await context.db.execute<{ function_name: string; grantees: string[] }>(sql`
      select
        p.proname as function_name,
        array(
          select case when acl.grantee = 0 then 'PUBLIC' else acl.grantee::regrole::text end
          from aclexplode(p.proacl) acl
          order by 1
        ) as grantees
      from pg_proc p
      where p.pronamespace = 'bg_shortlist_api'::regnamespace
      order by p.proname
    `);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.grantees, row.function_name).toEqual(["anon", "authenticated", "postgres"]);
    }
  });
});

describe("the authenticated role with organizer claims", () => {
  for (const table of APP_TABLES) {
    it(`can select from bg_shortlist.${table}`, async () => {
      const rows = await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
        tx.execute(sql.raw(`select * from bg_shortlist.${table}`)),
      );
      expect(Array.isArray(rows)).toBe(true);
    });
  }

  it("can insert, update and delete a saved filter", async () => {
    const readName = () =>
      asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
        tx.execute<{ name: string }>(sql`select name from bg_shortlist.saved_filters`),
      );

    await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
      tx.execute(
        sql`insert into bg_shortlist.saved_filters (name, definition) values ('Short games', '{}')`,
      ),
    );
    expect((await readName()).map((row) => row.name)).toEqual(["Short games"]);

    await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
      tx.execute(sql`update bg_shortlist.saved_filters set name = 'Quick games'`),
    );
    expect((await readName()).map((row) => row.name)).toEqual(["Quick games"]);

    await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
      tx.execute(sql`delete from bg_shortlist.saved_filters`),
    );
    expect(await readName()).toHaveLength(0);
  });

  it("can insert a shortlist and read it back", async () => {
    await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
      tx.execute(sql`
        insert into bg_shortlist.shortlists (name, start_date, end_date, filter_definition)
        values ('Con weekend', '2030-05-01', '2030-05-03', '{}')
      `),
    );
    const rows = await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
      tx.execute<{ name: string; status: string }>(
        sql`select name, status from bg_shortlist.shortlists`,
      ),
    );
    expect(rows.map((row) => ({ name: row.name, status: row.status }))).toEqual([
      { name: "Con weekend", status: "draft" },
    ]);
  });

  it("can read the games from the bgg schema", async () => {
    const rows = await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
      tx.execute<{ name: string }>(sql`select name from bgg.games where bgg_id = 13`),
    );
    expect(rows[0]?.name).toBe("Catan");
  });

  it("cannot write to the bgg schema", async () => {
    const code = await postgresErrorCodeOf(() =>
      asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) => tx.execute(sql`delete from bgg.games`)),
    );
    expect(code).toBe(PERMISSION_DENIED);
  });
});

describe("settings", () => {
  it("holds exactly one row, and refuses a second one", async () => {
    const code = await postgresErrorCodeOf(() =>
      context.db.execute(sql`insert into bg_shortlist.settings (id) values (false)`),
    );
    expect(code).toBe("23514");
    const rows = await context.db.execute<{ sufficient_votes: number; time_zone: string }>(
      sql`select sufficient_votes, time_zone from bg_shortlist.settings`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sufficient_votes: 5, time_zone: "America/Los_Angeles" });
  });
});

describe("GET /api/me", () => {
  it("answers 401 without a token", async () => {
    const response = await context.request("/api/me");
    expect(response.status).toBe(401);
  });

  it("answers 401 for a token that an unknown key signed", async () => {
    const token = await context.signToken({ email: "a@b.test" }, { signWithUnknownKey: true });
    const response = await context.app.request("/api/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("answers 401 for a valid token of the anon role", async () => {
    const token = await context.signToken({ role: "anon" });
    const response = await context.app.request("/api/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });

  it("answers 200 with the email for a valid organizer token", async () => {
    const token = await context.signToken({ email: "organizer@example.test" });
    const response = await context.app.request("/api/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      email: "organizer@example.test",
    });
  });
});

describe("a valid token of another user of the Supabase project", () => {
  const organizerRoutes: { method: string; path: string; body?: unknown }[] = [
    { method: "GET", path: "/api/me" },
    { method: "GET", path: "/api/shortlists" },
    { method: "GET", path: "/api/filters" },
    { method: "GET", path: "/api/settings/chips" },
    { method: "GET", path: "/api/filter-options" },
    { method: "POST", path: "/api/games/count", body: {} },
  ];

  for (const route of organizerRoutes) {
    it(`gets 401 from ${route.method} ${route.path}`, async () => {
      const token = await context.signToken({}, { subject: OTHER_USER_ID });
      const response = await context.app.request(route.path, {
        method: route.method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(route.body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: route.body === undefined ? undefined : JSON.stringify(route.body),
      });
      expect(response.status).toBe(401);
    });
  }

  it("does not change what participants can do", async () => {
    const shortlist = await context.seedShortlist();
    const response = await context.request(`/api/share/${shortlist.shareToken}`);
    expect(response.status).toBe(200);
  });
});

describe("GET /api/health", () => {
  it("answers ok when the database answers", async () => {
    const response = await context.request("/api/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "ok" });
  });
});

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
  "votes",
] as const;

const BGG_TABLES = ["games", "game_names", "collection_items", "users"] as const;

/** One real column of each app table, so that an update fails on permission and not on a name. */
const UPDATABLE_COLUMNS = {
  settings: "sufficient_votes",
  saved_filters: "name",
  filter_references: "filter_id",
  shortlists: "name",
  shortlist_games: "bgg_id",
  participants: "name",
  votes: "vote",
} satisfies Record<(typeof APP_TABLES)[number], string>;

const PRIVATE_TABLES = [
  "where_to_play.collections",
  "where_to_play.collection_games",
  "bgg.plays",
  "bgg.game_tags",
  "bgg.collection_items",
  "bgg.users",
] as const;

// The roles that a Supabase token or API key can lead to.
const SUPABASE_API_ROLES = ["authenticator", "anon", "authenticated", "service_role"] as const;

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
  it("are not executable by PUBLIC, only by anon", async () => {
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
      expect(row.grantees, row.function_name).toEqual(["anon", "postgres"]);
    }
  });
});

describe("the authenticated role, as any user of the Supabase project", () => {
  function asAuthenticatedUser(statement: string) {
    return context.db.transaction(async (transaction) => {
      await transaction.execute(sql`set local role authenticated`);
      const claims = JSON.stringify({ sub: OTHER_USER_ID, role: "authenticated" });
      await transaction.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      return transaction.execute(sql.raw(statement));
    });
  }

  for (const table of APP_TABLES) {
    it(`cannot select from bg_shortlist.${table}`, async () => {
      const code = await postgresErrorCodeOf(() =>
        asAuthenticatedUser(`select * from bg_shortlist.${table}`),
      );
      expect(code).toBe(PERMISSION_DENIED);
    });

    it(`cannot insert into bg_shortlist.${table}`, async () => {
      const code = await postgresErrorCodeOf(() =>
        asAuthenticatedUser(`insert into bg_shortlist.${table} default values`),
      );
      expect(code).toBe(PERMISSION_DENIED);
    });

    it(`cannot update bg_shortlist.${table}`, async () => {
      const column = UPDATABLE_COLUMNS[table];
      const code = await postgresErrorCodeOf(() =>
        asAuthenticatedUser(`update bg_shortlist.${table} set ${column} = ${column}`),
      );
      expect(code).toBe(PERMISSION_DENIED);
    });

    it(`cannot delete from bg_shortlist.${table}`, async () => {
      const code = await postgresErrorCodeOf(() =>
        asAuthenticatedUser(`delete from bg_shortlist.${table}`),
      );
      expect(code).toBe(PERMISSION_DENIED);
    });
  }

  for (const table of PRIVATE_TABLES) {
    it(`cannot select from ${table}`, async () => {
      const code = await postgresErrorCodeOf(() => asAuthenticatedUser(`select * from ${table}`));
      expect(code).toBe(PERMISSION_DENIED);
    });
  }

  it("cannot call the game details function", async () => {
    const code = await postgresErrorCodeOf(() =>
      asAuthenticatedUser("select bg_shortlist.game_details(13)"),
    );
    expect(code).toBe(PERMISSION_DENIED);
  });

  it("cannot call the internal phase function", async () => {
    const code = await postgresErrorCodeOf(() =>
      asAuthenticatedUser("select bg_shortlist.shortlist_phase('draft', current_date)"),
    );
    expect(code).toBe(PERMISSION_DENIED);
  });

  it("cannot call the participant functions", async () => {
    const code = await postgresErrorCodeOf(() =>
      asAuthenticatedUser("select bg_shortlist_api.get_shortlist('unknown-token')"),
    );
    expect(code).toBe(PERMISSION_DENIED);
  });
});

describe("the organizer role", () => {
  for (const role of SUPABASE_API_ROLES) {
    it(`is out of reach of the ${role} role`, async () => {
      const rows = await context.db.execute<{ can_switch: boolean }>(
        sql`select pg_has_role(${role}::name, 'bg_shortlist_organizer', 'SET') as can_switch`,
      );
      expect(rows[0]?.can_switch).toBe(false);
    });
  }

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

  it("can read the collections from the where_to_play schema", async () => {
    const rows = await asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
      tx.execute(sql`
        select c.name from where_to_play.collections c
        join where_to_play.collection_games g on g.collection_id = c.id
      `),
    );
    expect(rows.length).toBeGreaterThan(0);
  });

  for (const table of ["bgg.games", "where_to_play.collections"]) {
    it(`cannot insert into ${table}`, async () => {
      const code = await postgresErrorCodeOf(() =>
        asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
          tx.execute(sql.raw(`insert into ${table} default values`)),
        ),
      );
      expect(code).toBe(PERMISSION_DENIED);
    });

    it(`cannot delete from ${table}`, async () => {
      const code = await postgresErrorCodeOf(() =>
        asOrganizer(context.db, ORGANIZER_CLAIMS, (tx) =>
          tx.execute(sql.raw(`delete from ${table}`)),
        ),
      );
      expect(code).toBe(PERMISSION_DENIED);
    });
  }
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
  const PATH_PARAMETERS: Record<string, string> = {
    ":id": "33333333-3333-4333-8333-333333333333",
    ":bggId": "13",
  };

  // Read from the app, so that a new route is covered without a change here. `ALL` entries are
  // middleware.
  function organizerRoutes() {
    const routes = context.app.routes
      .filter((route) => route.method !== "ALL")
      .filter((route) => route.path !== "/api/health" && !route.path.startsWith("/api/share/"))
      .map((route) => {
        const path = route.path.replace(/:\w+/g, (name) => PATH_PARAMETERS[name] ?? name);
        return `${route.method} ${path}`;
      });
    return [...new Set(routes)];
  }

  it("gets 401 from every organizer route", async () => {
    const routes = organizerRoutes();
    expect(routes).toEqual(
      expect.arrayContaining([
        "GET /api/me",
        "GET /api/shortlists",
        "POST /api/games/count",
        `DELETE /api/filters/${PATH_PARAMETERS[":id"]}`,
      ]),
    );

    const token = await context.signToken({}, { subject: OTHER_USER_ID });
    const answers = await Promise.all(
      routes.map(async (route) => {
        const [method, path] = route.split(" ") as [string, string];
        // Not valid JSON, so a route that reads the body before it checks the user answers 400.
        const body = method === "GET" ? undefined : "not json";
        const response = await context.app.request(path, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          },
          body,
        });
        return `${route} ${response.status}`;
      }),
    );
    expect(answers).toEqual(routes.map((route) => `${route} 401`));
  });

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

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { summarizeSyncRuns } from "../sync-status/sync-status";
import { createOrganizerClient, type OrganizerClient } from "./organizer-client";
import { createTestContext, OTHER_USER_ID, type TestContext } from "./test-context";

// Other test files write runs of their own job to the same table at the same time. These tests
// use jobs with their own prefix and look only at those jobs.
const PREFIX = "sync-status-test-";

let context: TestContext;
let organizer: OrganizerClient;

type StatusBody = {
  lastSuccessfulSyncAt: string | null;
  jobs: {
    job: string;
    lastSuccessAt: string | null;
    lastFailure: { at: string; error: string | null } | null;
  }[];
};

beforeAll(async () => {
  context = await createTestContext();
  organizer = createOrganizerClient(context);
});
afterAll(async () => {
  await deleteRuns();
  await context.close();
});
beforeEach(deleteRuns);

async function deleteRuns() {
  await context.db.execute(sql`delete from bgg.sync_runs where job like ${`${PREFIX}%`}`);
}

async function recordRun(
  job: string,
  status: string,
  hoursAgo: number,
  error: string | null = null,
) {
  await context.db.execute(sql`
    insert into bgg.sync_runs (job, started_at, finished_at, status, error)
    values (${PREFIX + job}, now() - make_interval(hours => ${hoursAgo + 1}),
      ${status === "running" ? null : sql`now() - make_interval(hours => ${hoursAgo})`}, ${status}, ${error})
  `);
}

async function readStatus() {
  const response = await organizer.get("/api/sync-status");
  expect(response.status).toBe(200);
  const body = await organizer.readJson<StatusBody>(response);
  return {
    ...body,
    jobs: body.jobs.filter((job) => job.job.startsWith(PREFIX)),
  };
}

const hoursBefore = (isoTime: string | null) =>
  isoTime === null ? null : Math.round((Date.now() - Date.parse(isoTime)) / 3_600_000);

describe("GET /api/sync-status", () => {
  it("shows the last success of a job that never failed", async () => {
    await recordRun("collection", "succeeded", 5);
    await recordRun("collection", "succeeded", 2);

    const { jobs } = await readStatus();

    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.job).toBe(`${PREFIX}collection`);
    expect(hoursBefore(jobs[0]?.lastSuccessAt ?? null)).toBe(2);
    expect(jobs[0]?.lastFailure).toBeNull();
  });

  it("shows a failure that is newer than the last success, with its error", async () => {
    await recordRun("plays", "succeeded", 10);
    await recordRun("plays", "failed", 3, "BGG answered 429");

    const { jobs } = await readStatus();

    expect(hoursBefore(jobs[0]?.lastSuccessAt ?? null)).toBe(10);
    expect(jobs[0]?.lastFailure?.error).toBe("BGG answered 429");
    expect(hoursBefore(jobs[0]?.lastFailure?.at ?? null)).toBe(3);
  });

  it("hides a failure that is older than the last success", async () => {
    await recordRun("things", "failed", 10, "old error");
    await recordRun("things", "succeeded", 1);

    const { jobs } = await readStatus();

    expect(jobs[0]?.lastFailure).toBeNull();
    expect(hoursBefore(jobs[0]?.lastSuccessAt ?? null)).toBe(1);
  });

  it("treats a status other than succeeded and running as a failure", async () => {
    await recordRun("tags", "cancelled", 1, "stopped by hand");

    const { jobs } = await readStatus();

    expect(jobs[0]).toMatchObject({
      lastSuccessAt: null,
      lastFailure: { error: "stopped by hand" },
    });
  });

  it("does not count a run that is still running as a success or a failure", async () => {
    await recordRun("collection", "succeeded", 6);
    await recordRun("collection", "running", 0);

    const { jobs } = await readStatus();

    expect(hoursBefore(jobs[0]?.lastSuccessAt ?? null)).toBe(6);
    expect(jobs[0]?.lastFailure).toBeNull();
  });

  it("lists a job that only ran once and is still running, with no success", async () => {
    await recordRun("collection", "running", 0);

    const { jobs } = await readStatus();

    expect(jobs).toEqual([{ job: `${PREFIX}collection`, lastSuccessAt: null, lastFailure: null }]);
  });

  it("gives the latest success over all jobs as the last successful sync", async () => {
    await recordRun("collection", "succeeded", 30);
    await recordRun("plays", "succeeded", 2);
    await recordRun("things", "failed", 1, "boom");

    const body = await organizer.readJson<StatusBody>(await organizer.get("/api/sync-status"));

    // Other tests may have written newer runs, so the time is at least that of the newest of these.
    expect(Date.parse(body.lastSuccessfulSyncAt ?? "")).toBeGreaterThanOrEqual(
      Date.now() - 2 * 3_600_000 - 60_000,
    );
  });

  it("answers 401 without a token", async () => {
    expect((await context.request("/api/sync-status")).status).toBe(401);
  });

  it("answers 401 for another user of the Supabase project", async () => {
    const token = await context.signToken({}, { subject: OTHER_USER_ID });
    const response = await context.app.request("/api/sync-status", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });
});

describe("a database with no runs", () => {
  it("has no last success and no jobs", () => {
    expect(summarizeSyncRuns([])).toEqual({ lastSuccessfulSyncAt: null, jobs: [] });
  });
});

import { type SQL, sql } from "drizzle-orm";
import type { Transaction } from "../db/roles";

export type JobSyncStatus = {
  job: string;
  /** When the last successful run finished. */
  lastSuccessAt: string | null;
  /** The last failed run, only when it is newer than the last success. */
  lastFailure: { at: string; error: string | null } | null;
};

export type SyncStatus = {
  /** The latest success over all jobs. */
  lastSuccessfulSyncAt: string | null;
  jobs: JobSyncStatus[];
};

export type JobRunRow = {
  job: string;
  /** ISO 8601 in UTC. */
  last_success_at: string | null;
  last_failure_at: string | null;
  last_failure_error: string | null;
};

/**
 * Where-to-play owns `bgg.sync_runs`. A run that is not `succeeded` and not `running` counts as
 * a failure. A run that still runs says nothing about the last success or failure.
 */
export function summarizeSyncRuns(rows: JobRunRow[]): SyncStatus {
  const jobs = rows.map((row): JobSyncStatus => {
    const isFailureNewer =
      row.last_failure_at !== null &&
      (row.last_success_at === null ||
        Date.parse(row.last_failure_at) > Date.parse(row.last_success_at));
    return {
      job: row.job,
      lastSuccessAt: row.last_success_at,
      lastFailure:
        isFailureNewer && row.last_failure_at
          ? { at: row.last_failure_at, error: row.last_failure_error }
          : null,
    };
  });
  const successTimes = jobs.flatMap((job) => (job.lastSuccessAt ? [job.lastSuccessAt] : []));
  return { lastSuccessfulSyncAt: successTimes.sort().at(-1) ?? null, jobs };
}

const isoUtc = (time: SQL) =>
  sql`to_char(${time} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

export async function readSyncStatus(transaction: Transaction): Promise<SyncStatus> {
  const rows = await transaction.execute<JobRunRow>(sql`
    select j.job, ${isoUtc(sql`s.finished_at`)} as last_success_at,
      ${isoUtc(sql`f.at`)} as last_failure_at, f.error as last_failure_error
    from (select distinct job from bgg.sync_runs) j
    left join lateral (
      select max(r.finished_at) as finished_at
      from bgg.sync_runs r
      where r.job = j.job and r.status = 'succeeded'
    ) s on true
    left join lateral (
      select coalesce(r.finished_at, r.started_at) as at, r.error
      from bgg.sync_runs r
      where r.job = j.job and r.status not in ('succeeded', 'running')
      order by coalesce(r.finished_at, r.started_at) desc, r.id desc
      limit 1
    ) f on true
    order by j.job
  `);
  return summarizeSyncRuns([...rows]);
}

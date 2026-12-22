export const UNIQUE_VIOLATION = "23505";

/** Reads the Postgres error fields. Drizzle wraps the driver error as `cause`. */
export function postgresErrorOf(error: unknown): { code?: string; constraint_name?: string } {
  const wrapped = (error as { cause?: object } | null)?.cause;
  return (wrapped ?? error ?? {}) as { code?: string; constraint_name?: string };
}

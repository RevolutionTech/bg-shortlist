/** Runs `work` and returns the Postgres error code it fails with. Fails the test if it succeeds. */
export async function postgresErrorCodeOf(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    const code = cause?.code ?? (error as { code?: string }).code;
    if (code) return code;
    throw error;
  }
  throw new Error("Expected the database to refuse this, but it succeeded.");
}

export const PERMISSION_DENIED = "42501";
export const CHECK_VIOLATION = "23514";

/** A failed answer from the server, with its status and the error code in the body. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`The server answered ${status}.`);
  }

  /** The `error` code of the body, such as "name_taken". */
  get code(): string | null {
    const body = this.body as { error?: unknown } | null;
    return typeof body?.error === "string" ? body.error : null;
  }
}

/** Throws an `ApiError` when the response is not a success. Returns the JSON body otherwise. */
export async function readSuccess<Body>(response: {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}): Promise<Body> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body);
  }
  return (await response.json()) as Body;
}

/** Throws an `ApiError` when the response is not a success. For answers that have no body. */
export async function readNoContent(response: {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}): Promise<void> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body);
  }
}

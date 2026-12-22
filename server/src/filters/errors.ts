export type FilterErrorBody =
  | { error: "unknown_filter"; filterIds: string[] }
  | { error: "reference_cycle"; path: string[] }
  | { error: "filter_too_large" };

/** A refusal that the caller can fix. The status tells the route which HTTP code to send. */
export class FilterRefusal extends Error {
  constructor(
    readonly body: FilterErrorBody,
    readonly status: 400 | 409,
  ) {
    super(body.error);
  }
}

export const unknownFilter = (filterIds: string[]) =>
  new FilterRefusal({ error: "unknown_filter", filterIds }, 400);
export const referenceCycle = (path: string[]) =>
  new FilterRefusal({ error: "reference_cycle", path }, 409);
export const filterTooLarge = () => new FilterRefusal({ error: "filter_too_large" }, 400);

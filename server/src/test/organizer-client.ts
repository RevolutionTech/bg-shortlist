import type { CriterionNode, FilterDefinition, FilterNode } from "../filters/definition";
import type { TestContext } from "./test-context";

type CriterionFields = DistributiveOmit<CriterionNode, "kind" | "not">;
type DistributiveOmit<Union, Key extends PropertyKey> = Union extends unknown
  ? Omit<Union, Key>
  : never;

export type MatchOf<Name extends CriterionNode["criterion"]> =
  Extract<CriterionNode, { criterion: Name }> extends { match: infer Match } ? Match : never;

/** A criterion node. Pass `not: true` to negate it. */
export function criterion(fields: CriterionFields, options: { not?: boolean } = {}) {
  return { kind: "criterion", not: options.not ?? false, ...fields } as CriterionNode;
}

export function group(
  operator: "and" | "or",
  children: FilterNode[],
  options: { not?: boolean } = {},
) {
  return { kind: "group", operator, not: options.not ?? false, children } as const;
}

export function reference(filterId: string, options: { not?: boolean } = {}) {
  return { kind: "savedFilter", filterId, not: options.not ?? false } as const;
}

/** A filter whose root group is an AND of the nodes. */
export function filterOf(...nodes: FilterNode[]): FilterDefinition {
  return { version: 1, root: group("and", nodes) };
}

export function createOrganizerClient(context: TestContext) {
  async function send(path: string, method: string, body?: unknown) {
    const token = await context.signToken({});
    return context.app.request(path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function readJson<Body>(response: Response) {
    return (await response.json()) as Body;
  }

  /** The IDs of the games that match, in name order, from `firstId` to `lastId`. */
  async function matchingIds(
    filter: FilterDefinition | undefined,
    firstId: number,
    lastId: number,
  ) {
    const response = await send("/api/games/search", "POST", {
      filter,
      sort: "name",
      direction: "asc",
      limit: 200,
    });
    if (response.status !== 200) {
      throw new Error(`Search answered ${response.status}: ${await response.text()}`);
    }
    const { games } = await readJson<{ games: { bggId: number }[] }>(response);
    return games
      .map((game) => game.bggId)
      .filter((bggId) => bggId >= firstId && bggId <= lastId)
      .sort((first, second) => first - second);
  }

  return {
    get: (path: string) => send(path, "GET"),
    post: (path: string, body?: unknown) => send(path, "POST", body),
    patch: (path: string, body?: unknown) => send(path, "PATCH", body),
    put: (path: string, body?: unknown) => send(path, "PUT", body),
    delete: (path: string) => send(path, "DELETE"),
    readJson,
    matchingIds,
  };
}

export type OrganizerClient = ReturnType<typeof createOrganizerClient>;

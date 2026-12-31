import { z } from "zod";

// This file must not use Node-only APIs, so the client can import it.

export const MAX_GROUP_DEPTH = 8;
export const MAX_NODES = 200;

export const COLLECTION_STATUSES = [
  "own",
  "prev_owned",
  "for_trade",
  "want",
  "want_to_play",
  "want_to_buy",
  "wishlist",
  "preordered",
] as const;

const positiveInteger = z.number().int().min(1).max(1_000_000);
const nonNegativeInteger = z.number().int().min(0).max(1_000_000);
const year = z.number().int().min(-10_000).max(10_000);
const identifier = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const nonEmptyText = z.string().min(1).max(200);
const nonEmptyList = <Item extends z.ZodType>(item: Item) => z.array(item).min(1).max(200);

const inclusiveRange = <Type extends string>(type: Type, bound: z.ZodNumber) =>
  z
    .object({ type: z.literal(type), from: bound, to: bound })
    .refine((range) => range.from <= range.to, { message: "from must not be greater than to" });

const playCountMatch = z.discriminatedUnion("type", [
  z.object({ type: z.literal("equals"), count: nonNegativeInteger }),
  z.object({ type: z.literal("atLeast"), count: nonNegativeInteger }),
  z.object({ type: z.literal("atMost"), count: nonNegativeInteger }),
  inclusiveRange("between", nonNegativeInteger),
  z.object({ type: z.literal("played") }),
  z.object({ type: z.literal("notPlayed") }),
]);

const isoDate = z.iso.date();

/** Plays between two dates. Stored filters of this form have no `type` key. */
const absolutePlayedOn = z
  .strictObject({ from: isoDate.optional(), to: isoDate.optional() })
  .refine((range) => range.from !== undefined || range.to !== undefined, {
    message: "Give a from date, a to date, or both",
  })
  .refine((range) => range.from === undefined || range.to === undefined || range.from <= range.to, {
    message: "from must not be after to",
  });

/** The last N calendar days, counting today. */
const relativePlayedOn = z.strictObject({
  type: z.literal("last"),
  days: z.number().int().min(1).max(36_500),
});

/** Narrows the plays that a play count adds up. */
const playedOnRange = z.union([relativePlayedOn, absolutePlayedOn]);

const playersAtPlay = z.discriminatedUnion("type", [
  z.object({ type: z.literal("equals"), players: positiveInteger }),
  z.object({ type: z.literal("atLeast"), players: positiveInteger }),
  z.object({ type: z.literal("atMost"), players: positiveInteger }),
  inclusiveRange("between", positiveInteger),
]);

const insufficientData = z.enum(["include", "exclude"]).default("exclude");

const criterionOf = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object({ kind: z.literal("criterion"), not: z.boolean(), ...shape });

const criterionNode = z.discriminatedUnion("criterion", [
  criterionOf({
    criterion: z.literal("gameType"),
    match: z.object({
      type: z.literal("isOneOf"),
      values: nonEmptyList(z.enum(["base_game", "expansion"])),
    }),
  }),
  criterionOf({
    criterion: z.literal("collectionStatus"),
    match: z.object({
      type: z.enum(["isOneOf", "hasAllOf"]),
      values: nonEmptyList(z.enum(COLLECTION_STATUSES)),
    }),
  }),
  criterionOf({
    criterion: z.literal("yearPublished"),
    match: z.discriminatedUnion("type", [
      z.object({ type: z.literal("equals"), year }),
      z.object({ type: z.literal("before"), year }),
      z.object({ type: z.literal("after"), year }),
      inclusiveRange("between", year),
    ]),
  }),
  criterionOf({
    criterion: z.literal("primaryPublisher"),
    match: z.object({ type: z.literal("isOneOf"), values: nonEmptyList(identifier) }),
  }),
  criterionOf({
    criterion: z.literal("category"),
    match: z.object({ type: z.enum(["hasAnyOf", "hasAllOf"]), values: nonEmptyList(identifier) }),
  }),
  criterionOf({
    criterion: z.literal("mechanic"),
    match: z.object({ type: z.enum(["hasAnyOf", "hasAllOf"]), values: nonEmptyList(identifier) }),
  }),
  criterionOf({
    criterion: z.literal("family"),
    match: z.object({ type: z.enum(["hasAnyOf", "hasAllOf"]), values: nonEmptyList(identifier) }),
  }),
  criterionOf({
    criterion: z.literal("playingTime"),
    match: z.discriminatedUnion("type", [
      z.object({ type: z.literal("fitsWithin"), minutes: nonNegativeInteger }),
      z.object({ type: z.literal("atLeast"), minutes: nonNegativeInteger }),
      inclusiveRange("between", nonNegativeInteger),
    ]),
  }),
  criterionOf({
    criterion: z.literal("inventoryLocation"),
    match: z.discriminatedUnion("type", [
      z.object({ type: z.literal("isOneOf"), values: nonEmptyList(nonEmptyText) }),
      z.object({ type: z.literal("hasNone") }),
    ]),
  }),
  criterionOf({
    criterion: z.literal("playCount"),
    match: playCountMatch,
    location: z
      .object({ type: z.literal("isOneOf"), values: nonEmptyList(nonEmptyText) })
      .optional(),
    playedOn: playedOnRange.optional(),
    players: playersAtPlay.optional(),
  }),
  criterionOf({
    criterion: z.literal("officialPlayerCount"),
    match: z.discriminatedUnion("type", [
      z.object({ type: z.literal("supports"), players: positiveInteger }),
      inclusiveRange("supportsAllOf", positiveInteger),
      inclusiveRange("exactly", positiveInteger),
    ]),
  }),
  criterionOf({
    criterion: z.literal("recommendedPlayerCount"),
    players: positiveInteger,
    insufficientData,
  }),
  criterionOf({
    criterion: z.literal("bestPlayerCount"),
    players: positiveInteger,
    insufficientData,
  }),
  criterionOf({
    criterion: z.literal("tags"),
    match: z.object({
      type: z.enum(["hasAnyOf", "hasAllOf", "hasNone"]),
      values: nonEmptyList(nonEmptyText),
    }),
  }),
  criterionOf({
    criterion: z.literal("collection"),
    match: z.object({ type: z.enum(["isInAnyOf", "isInAllOf"]), values: nonEmptyList(identifier) }),
  }),
]);

export type CriterionNode = z.infer<typeof criterionNode>;
export type CriterionName = CriterionNode["criterion"];

/** Every criterion name, in the order of the criteria table. */
export const CRITERION_NAMES: readonly CriterionName[] = criterionNode.options.map(
  (option) => option.shape.criterion.value,
);
export type CollectionStatus = (typeof COLLECTION_STATUSES)[number];

export type SavedFilterReferenceNode = { kind: "savedFilter"; filterId: string; not: boolean };
export type GroupNode = {
  kind: "group";
  operator: "and" | "or";
  not: boolean;
  children: FilterNode[];
};
export type FilterNode = GroupNode | SavedFilterReferenceNode | CriterionNode;

const savedFilterReferenceNode = z.object({
  kind: z.literal("savedFilter"),
  filterId: z.uuid(),
  not: z.boolean(),
});

const groupNode: z.ZodType<GroupNode> = z.lazy(() =>
  z.object({
    kind: z.literal("group"),
    operator: z.enum(["and", "or"]),
    not: z.boolean(),
    children: z.array(filterNode).max(MAX_NODES),
  }),
);

const filterNode: z.ZodType<FilterNode> = z.lazy(() =>
  z.union([groupNode, savedFilterReferenceNode, criterionNode]),
);

/** Group nesting depth. The root group is depth 1. Criteria and references add no depth. */
export function groupDepthOf(node: FilterNode): number {
  if (node.kind !== "group") return 0;
  return 1 + Math.max(0, ...node.children.map(groupDepthOf));
}

export function countNodes(node: FilterNode): number {
  if (node.kind !== "group") return 1;
  return 1 + node.children.reduce((total, child) => total + countNodes(child), 0);
}

export const filterDefinitionSchema = z
  .object({ version: z.literal(1), root: groupNode })
  .superRefine((definition, context) => {
    if (groupDepthOf(definition.root) > MAX_GROUP_DEPTH) {
      context.addIssue({
        code: "custom",
        message: `Groups can be nested at most ${MAX_GROUP_DEPTH} levels deep.`,
      });
    }
    if (countNodes(definition.root) > MAX_NODES) {
      context.addIssue({
        code: "custom",
        message: `A filter can have at most ${MAX_NODES} nodes.`,
      });
    }
  });

export type FilterDefinition = { version: 1; root: GroupNode };

/** A filter tree after every saved filter reference has been replaced by that filter's root. */
export type ResolvedGroup = {
  kind: "group";
  operator: "and" | "or";
  not: boolean;
  children: ResolvedNode[];
};
export type ResolvedNode = ResolvedGroup | CriterionNode;

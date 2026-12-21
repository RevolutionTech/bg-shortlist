import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { AccessTokenVerifier } from "../auth/access-token";
import { createOrganizerOnly, type OrganizerVariables } from "../auth/organizer-only";
import type { Database } from "../db/client";
import { asOrganizer } from "../db/roles";
import { filterDefinitionSchema } from "../filters/definition";
import { FilterRefusal } from "../filters/errors";
import { SORTS } from "../games/sorts";
import { jsonBody } from "../validation";
import { ShortlistRefusal } from "./errors";
import {
  addGame,
  createShortlist,
  deleteShortlist,
  getShortlistDetail,
  listShortlists,
  openShortlist,
  removeGame,
  updateShortlistDetails,
} from "./shortlist-service";
import { applyUpdate, checkForUpdate } from "./shortlist-update";

const MAX_NAME_LENGTH = 100;
const MAX_LOCATION_LENGTH = 200;
const MAX_NOTE_LENGTH = 2000;

const textOfLength = (maxLength: number) =>
  z
    .string()
    .trim()
    .refine((text) => [...text].length <= maxLength, {
      message: `Use at most ${maxLength} characters.`,
    });

const nameSchema = textOfLength(MAX_NAME_LENGTH).refine((text) => text.length >= 1, {
  message: "Give a name.",
});
// An empty text clears the field, the same as null.
const optionalText = (maxLength: number) =>
  textOfLength(maxLength).transform((text) => (text === "" ? null : text));

const dateSchema = z.iso.date();

const createBodySchema = z.object({
  name: nameSchema,
  startDate: dateSchema,
  endDate: dateSchema,
  location: optionalText(MAX_LOCATION_LENGTH).nullish(),
  note: optionalText(MAX_NOTE_LENGTH).nullish(),
  source: z.union([
    z.object({ savedFilterId: z.uuid() }),
    z.object({ filter: filterDefinitionSchema }),
  ]),
});

const updateBodySchema = z
  .object({
    name: nameSchema.optional(),
    startDate: dateSchema.optional(),
    endDate: dateSchema.optional(),
    location: optionalText(MAX_LOCATION_LENGTH).nullable().optional(),
    note: optionalText(MAX_NOTE_LENGTH).nullable().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Send at least one change.",
  });

const addGameBodySchema = z.object({ bggId: z.number().int().min(1).max(2_147_483_647) });

const idParamSchema = z.object({ id: z.uuid() });
const gameParamSchema = z.object({
  id: z.uuid(),
  bggId: z.coerce.number().int().min(1).max(2_147_483_647),
});

const detailQuerySchema = z.object({
  sort: z.enum([...SORTS, "votes"]).default("votes"),
  dir: z.enum(["asc", "desc"]).default("desc"),
});

const paramValidator = <Schema extends z.ZodType>(schema: Schema) =>
  zValidator("param", schema, (result, c) => {
    if (!result.success) return c.json({ error: "not_found" as const }, 404);
  });

export type ShortlistRoutesDependencies = {
  db: Database;
  verifyAccessToken: AccessTokenVerifier;
};

const refusalOf = (error: unknown) =>
  error instanceof ShortlistRefusal || error instanceof FilterRefusal ? error : null;

// `GET /:id` and the participant route `GET /:shareToken` match the same paths. The pattern lets
// only UUIDs reach this route. A share token has no dashes, so it goes on to the participant
// route.
export const SHORTLIST_ID_PATH = "/:id{[0-9a-f-]{36}}";

/**
 * The organizer routes of `/api/shortlists`. Participant routes share this base path, so the
 * sign-in check is on each route and not on the whole group.
 */
export function createShortlistRoutes({ db, verifyAccessToken }: ShortlistRoutesDependencies) {
  const organizerOnly = createOrganizerOnly(verifyAccessToken);

  return new Hono<{ Variables: OrganizerVariables }>()
    .get("/", organizerOnly, async (c) => {
      const items = await asOrganizer(db, c.get("organizerClaims"), listShortlists);
      return c.json({ shortlists: items }, 200);
    })
    .post("/", organizerOnly, jsonBody(createBodySchema), async (c) => {
      const body = c.req.valid("json");
      try {
        const created = await asOrganizer(db, c.get("organizerClaims"), (tx) =>
          createShortlist(tx, {
            name: body.name,
            startDate: body.startDate,
            endDate: body.endDate,
            location: body.location ?? null,
            note: body.note ?? null,
            source: body.source,
          }),
        );
        return c.json(created, 201);
      } catch (error) {
        const refusal = refusalOf(error);
        if (refusal) return c.json(refusal.body, refusal.status);
        throw error;
      }
    })
    .get(
      SHORTLIST_ID_PATH,
      organizerOnly,
      paramValidator(idParamSchema),
      zValidator("query", detailQuerySchema),
      async (c) => {
        const { id } = c.req.valid("param");
        const { sort, dir } = c.req.valid("query");
        const detail = await asOrganizer(db, c.get("organizerClaims"), (tx) =>
          getShortlistDetail(tx, id, { sort, direction: dir }),
        );
        return detail ? c.json(detail, 200) : c.json({ error: "not_found" as const }, 404);
      },
    )
    .patch(
      "/:id",
      organizerOnly,
      paramValidator(idParamSchema),
      jsonBody(updateBodySchema),
      async (c) => {
        const { id } = c.req.valid("param");
        const changes = c.req.valid("json");
        try {
          await asOrganizer(db, c.get("organizerClaims"), (tx) =>
            updateShortlistDetails(tx, id, changes),
          );
          return c.body(null, 204);
        } catch (error) {
          const refusal = refusalOf(error);
          if (refusal) return c.json(refusal.body, refusal.status);
          throw error;
        }
      },
    )
    .post("/:id/open", organizerOnly, paramValidator(idParamSchema), async (c) => {
      const { id } = c.req.valid("param");
      try {
        await asOrganizer(db, c.get("organizerClaims"), (tx) => openShortlist(tx, id));
        return c.body(null, 204);
      } catch (error) {
        const refusal = refusalOf(error);
        if (refusal) return c.json(refusal.body, refusal.status);
        throw error;
      }
    })
    .delete("/:id", organizerOnly, paramValidator(idParamSchema), async (c) => {
      const { id } = c.req.valid("param");
      try {
        await asOrganizer(db, c.get("organizerClaims"), (tx) => deleteShortlist(tx, id));
        return c.body(null, 204);
      } catch (error) {
        const refusal = refusalOf(error);
        if (refusal) return c.json(refusal.body, refusal.status);
        throw error;
      }
    })
    .post(
      "/:id/games",
      organizerOnly,
      paramValidator(idParamSchema),
      jsonBody(addGameBodySchema),
      async (c) => {
        const { id } = c.req.valid("param");
        const { bggId } = c.req.valid("json");
        try {
          await asOrganizer(db, c.get("organizerClaims"), (tx) => addGame(tx, id, bggId));
          return c.json({ bggId }, 201);
        } catch (error) {
          const refusal = refusalOf(error);
          if (refusal) return c.json(refusal.body, refusal.status);
          throw error;
        }
      },
    )
    .delete("/:id/games/:bggId", organizerOnly, paramValidator(gameParamSchema), async (c) => {
      const { id, bggId } = c.req.valid("param");
      try {
        await asOrganizer(db, c.get("organizerClaims"), (tx) => removeGame(tx, id, bggId));
        return c.body(null, 204);
      } catch (error) {
        const refusal = refusalOf(error);
        if (refusal) return c.json(refusal.body, refusal.status);
        throw error;
      }
    })
    .get("/:id/update", organizerOnly, paramValidator(idParamSchema), async (c) => {
      const { id } = c.req.valid("param");
      try {
        const check = await asOrganizer(db, c.get("organizerClaims"), (tx) =>
          checkForUpdate(tx, id),
        );
        return c.json(check, 200);
      } catch (error) {
        const refusal = refusalOf(error);
        if (refusal) return c.json(refusal.body, refusal.status);
        throw error;
      }
    })
    .post("/:id/update", organizerOnly, paramValidator(idParamSchema), async (c) => {
      const { id } = c.req.valid("param");
      try {
        const result = await asOrganizer(db, c.get("organizerClaims"), (tx) => applyUpdate(tx, id));
        return c.json(result, 200);
      } catch (error) {
        const refusal = refusalOf(error);
        if (refusal) return c.json(refusal.body, refusal.status);
        throw error;
      }
    });
}

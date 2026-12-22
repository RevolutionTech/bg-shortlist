import { Hono } from "hono";
import { z } from "zod";
import type { AccessTokenVerifier } from "../auth/access-token";
import { createOrganizerOnly, type OrganizerVariables } from "../auth/organizer-only";
import type { Database } from "../db/client";
import { asOrganizer } from "../db/roles";
import { jsonBody, uuidParam } from "../validation";
import { filterDefinitionSchema } from "./definition";
import { FilterRefusal } from "./errors";
import {
  createSavedFilter,
  deleteSavedFilter,
  duplicateSavedFilter,
  findUsages,
  getSavedFilter,
  listSavedFilters,
  NameTakenError,
  setSavedFilterFavourite,
  updateSavedFilter,
} from "./saved-filters";

const MAX_NAME_LENGTH = 100;

const nameSchema = z
  .string()
  .trim()
  .refine((name) => [...name].length >= 1 && [...name].length <= MAX_NAME_LENGTH, {
    message: `Give a name of 1 to ${MAX_NAME_LENGTH} characters.`,
  });

const createBodySchema = z.object({ name: nameSchema, definition: filterDefinitionSchema });
const updateBodySchema = z
  .object({ name: nameSchema.optional(), definition: filterDefinitionSchema.optional() })
  .refine((body) => body.name !== undefined || body.definition !== undefined, {
    message: "Send a name, a definition, or both.",
  });
const favouriteBodySchema = z.object({ favourite: z.boolean() });
const idParamSchema = z.object({ id: z.uuid() });

const NOT_FOUND = { error: "not_found" as const };
const NAME_TAKEN = { error: "name_taken" as const };

export type FilterRoutesDependencies = {
  db: Database;
  verifyAccessToken: AccessTokenVerifier;
};

export function createFilterRoutes({ db, verifyAccessToken }: FilterRoutesDependencies) {
  const organizerOnly = createOrganizerOnly(verifyAccessToken);

  return new Hono<{ Variables: OrganizerVariables }>()
    .use(organizerOnly)
    .get("/", async (c) => {
      const filters = await asOrganizer(db, c.get("organizerClaims"), listSavedFilters);
      return c.json({ filters }, 200);
    })
    .get("/:id", uuidParam(idParamSchema), async (c) => {
      const { id } = c.req.valid("param");
      const filter = await asOrganizer(db, c.get("organizerClaims"), (tx) =>
        getSavedFilter(tx, id),
      );
      return filter ? c.json(filter, 200) : c.json(NOT_FOUND, 404);
    })
    .post("/", jsonBody(createBodySchema), async (c) => {
      const body = c.req.valid("json");
      try {
        const filter = await asOrganizer(db, c.get("organizerClaims"), (tx) =>
          createSavedFilter(tx, body),
        );
        return c.json(filter, 201);
      } catch (error) {
        if (error instanceof NameTakenError) return c.json(NAME_TAKEN, 409);
        if (error instanceof FilterRefusal) return c.json(error.body, error.status);
        throw error;
      }
    })
    .patch("/:id", uuidParam(idParamSchema), jsonBody(updateBodySchema), async (c) => {
      const { id } = c.req.valid("param");
      const changes = c.req.valid("json");
      try {
        const filter = await asOrganizer(db, c.get("organizerClaims"), (tx) =>
          updateSavedFilter(tx, id, changes),
        );
        return filter ? c.json(filter, 200) : c.json(NOT_FOUND, 404);
      } catch (error) {
        if (error instanceof NameTakenError) return c.json(NAME_TAKEN, 409);
        if (error instanceof FilterRefusal) return c.json(error.body, error.status);
        throw error;
      }
    })
    .put("/:id/favourite", uuidParam(idParamSchema), jsonBody(favouriteBodySchema), async (c) => {
      const { id } = c.req.valid("param");
      const { favourite } = c.req.valid("json");
      const filter = await asOrganizer(db, c.get("organizerClaims"), (tx) =>
        setSavedFilterFavourite(tx, id, favourite),
      );
      return filter ? c.json(filter, 200) : c.json(NOT_FOUND, 404);
    })
    .post("/:id/duplicate", uuidParam(idParamSchema), async (c) => {
      const { id } = c.req.valid("param");
      try {
        const filter = await asOrganizer(db, c.get("organizerClaims"), (tx) =>
          duplicateSavedFilter(tx, id),
        );
        return filter ? c.json(filter, 201) : c.json(NOT_FOUND, 404);
      } catch (error) {
        if (error instanceof NameTakenError) return c.json(NAME_TAKEN, 409);
        throw error;
      }
    })
    .get("/:id/usages", uuidParam(idParamSchema), async (c) => {
      const { id } = c.req.valid("param");
      const usages = await asOrganizer(db, c.get("organizerClaims"), async (tx) =>
        (await getSavedFilter(tx, id)) ? findUsages(tx, id) : null,
      );
      return usages ? c.json(usages, 200) : c.json(NOT_FOUND, 404);
    })
    .delete("/:id", uuidParam(idParamSchema), async (c) => {
      const { id } = c.req.valid("param");
      const result = await asOrganizer(db, c.get("organizerClaims"), (tx) =>
        deleteSavedFilter(tx, id),
      );
      if (result.outcome === "not_found") return c.json(NOT_FOUND, 404);
      if (result.outcome === "in_use") {
        return c.json({ error: "filter_in_use" as const, usages: result.usages }, 409);
      }
      return c.body(null, 204);
    });
}

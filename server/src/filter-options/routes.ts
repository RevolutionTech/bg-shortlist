import { Hono } from "hono";
import { z } from "zod";
import type { AccessTokenVerifier } from "../auth/access-token";
import { createOrganizerOnly, type OrganizerVariables } from "../auth/organizer-only";
import type { Database } from "../db/client";
import { asOrganizer } from "../db/roles";
import { filterDefinitionSchema } from "../filters/definition";
import { FilterRefusal } from "../filters/errors";
import { searchTextSchema } from "../games/routes";
import { jsonBody } from "../validation";
import { AVAILABLE_OPTIONS, listAvailableValues, listFilterOptions } from "./options";

const availableBodySchema = z.object({
  option: z.enum(AVAILABLE_OPTIONS),
  filter: filterDefinitionSchema.optional(),
  search: searchTextSchema.optional(),
});

export type FilterOptionsRoutesDependencies = {
  db: Database;
  verifyAccessToken: AccessTokenVerifier;
};

export function createFilterOptionsRoutes({
  db,
  verifyAccessToken,
}: FilterOptionsRoutesDependencies) {
  const organizerOnly = createOrganizerOnly(verifyAccessToken);

  return new Hono<{ Variables: OrganizerVariables }>()
    .use(organizerOnly)
    .get("/", async (c) => {
      const options = await asOrganizer(db, c.get("organizerClaims"), listFilterOptions);
      return c.json(options, 200);
    })
    .post("/available", jsonBody(availableBodySchema), async (c) => {
      const body = c.req.valid("json");
      try {
        const values = await asOrganizer(db, c.get("organizerClaims"), (transaction) =>
          listAvailableValues(transaction, body),
        );
        return c.json({ values }, 200);
      } catch (error) {
        if (error instanceof FilterRefusal) return c.json(error.body, error.status);
        throw error;
      }
    });
}

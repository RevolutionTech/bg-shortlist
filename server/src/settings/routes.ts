import { Hono } from "hono";
import { z } from "zod";
import type { AccessTokenVerifier } from "../auth/access-token";
import { createOrganizerOnly, type OrganizerVariables } from "../auth/organizer-only";
import type { Database } from "../db/client";
import { asOrganizer } from "../db/roles";
import { jsonBody } from "../validation";
import { chipCriteriaSchema, readChipCriteria, writeChipCriteria } from "./chips";

const chipsBodySchema = z.object({ criteria: chipCriteriaSchema });

export type SettingsRoutesDependencies = {
  db: Database;
  verifyAccessToken: AccessTokenVerifier;
};

export function createSettingsRoutes({ db, verifyAccessToken }: SettingsRoutesDependencies) {
  const organizerOnly = createOrganizerOnly(verifyAccessToken);

  return new Hono<{ Variables: OrganizerVariables }>()
    .use(organizerOnly)
    .get("/chips", async (c) => {
      const criteria = await asOrganizer(db, c.get("organizerClaims"), readChipCriteria);
      return c.json({ criteria }, 200);
    })
    .put("/chips", jsonBody(chipsBodySchema), async (c) => {
      const { criteria } = c.req.valid("json");
      await asOrganizer(db, c.get("organizerClaims"), (transaction) =>
        writeChipCriteria(transaction, criteria),
      );
      return c.json({ criteria }, 200);
    });
}

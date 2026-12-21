import { Hono } from "hono";
import type { AccessTokenVerifier } from "../auth/access-token";
import { createOrganizerOnly, type OrganizerVariables } from "../auth/organizer-only";
import type { Database } from "../db/client";
import { asOrganizer } from "../db/roles";
import { readSyncStatus } from "./sync-status";

export type SyncStatusRoutesDependencies = {
  db: Database;
  verifyAccessToken: AccessTokenVerifier;
};

export function createSyncStatusRoutes({ db, verifyAccessToken }: SyncStatusRoutesDependencies) {
  return new Hono<{ Variables: OrganizerVariables }>()
    .use(createOrganizerOnly(verifyAccessToken))
    .get("/", async (c) => {
      const status = await asOrganizer(db, c.get("organizerClaims"), readSyncStatus);
      return c.json(status, 200);
    });
}

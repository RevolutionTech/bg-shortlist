import { sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AccessTokenVerifier } from "./auth/access-token";
import { onlyOrganizerUser } from "./auth/only-organizer-user";
import { createOrganizerOnly } from "./auth/organizer-only";
import type { Database } from "./db/client";
import { createFilterOptionsRoutes } from "./filter-options/routes";
import { createFilterRoutes } from "./filters/routes";
import { createGamesRoutes } from "./games/routes";
import { createSettingsRoutes } from "./settings/routes";
import { createShortlistRoutes } from "./shortlists/organizer-routes";
import { createParticipantRoutes } from "./shortlists/participant-routes";
import { createSyncStatusRoutes } from "./sync-status/routes";

export type AppDependencies = {
  db: Database;
  verifyAccessToken: AccessTokenVerifier;
  /** The `sub` of the one user who is the organizer. Other users of the Supabase project are not. */
  organizerUserId: string;
};

// Keep this module free of Node-only APIs so the same app can run on serverless runtimes.
export function createApp({
  db,
  verifyAccessToken: verifyAnyUser,
  organizerUserId,
}: AppDependencies) {
  const verifyAccessToken = onlyOrganizerUser(verifyAnyUser, organizerUserId);
  const organizerOnly = createOrganizerOnly(verifyAccessToken);

  return new Hono()
    .basePath("/api")
    .get("/health", async (c) => {
      try {
        await db.execute(sql`select 1`);
        return c.json({ status: "ok" as const, database: "ok" as const }, 200);
      } catch {
        return c.json({ status: "error" as const, database: "unreachable" as const }, 503);
      }
    })
    .get("/me", organizerOnly, (c) => {
      const { sub, email } = c.get("organizerClaims");
      return c.json({ id: sub, email: email ?? null }, 200);
    })
    .route("/games", createGamesRoutes({ db, verifyAccessToken }))
    .route("/filters", createFilterRoutes({ db, verifyAccessToken }))
    .route("/filter-options", createFilterOptionsRoutes({ db, verifyAccessToken }))
    .route("/settings", createSettingsRoutes({ db, verifyAccessToken }))
    .route("/shortlists", createShortlistRoutes({ db, verifyAccessToken }))
    .route("/sync-status", createSyncStatusRoutes({ db, verifyAccessToken }))
    .route("/share", createParticipantRoutes({ db }));
}

export type AppType = ReturnType<typeof createApp>;

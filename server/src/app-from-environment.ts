import { createApp } from "./app";
import { createAccessTokenVerifierFromEnvironment } from "./auth/access-token-from-environment";
import { createDatabase } from "./db/client";

/** Builds the app for a Node.js entry point. Call it once for each process. */
export function createAppFromEnvironment(environment: NodeJS.ProcessEnv) {
  const databaseUrl = environment.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is not set. For local development, copy server/.env.example to server/.env.",
    );
  }

  const organizerUserId = environment.ORGANIZER_USER_ID;
  if (!organizerUserId) {
    throw new Error(
      "ORGANIZER_USER_ID is not set. Set it to the ID of the organizer in Supabase Auth. For local development, copy server/.env.example to server/.env.",
    );
  }

  return createApp({
    organizerUserId,
    db: createDatabase(databaseUrl),
    verifyAccessToken: createAccessTokenVerifierFromEnvironment(environment),
  });
}

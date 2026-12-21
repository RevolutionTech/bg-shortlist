import type { AppType } from "@bg-shortlist/server";
import { hc } from "hono/client";
import type { Auth } from "./auth";

/** The typed client for the server. It sends the organizer's token when somebody is signed in. */
export function createApiClient(auth: Auth) {
  return hc<AppType>("/", {
    headers: async (): Promise<Record<string, string>> => {
      const accessToken = await auth.getAccessToken();
      return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
    },
  });
}

export type ApiClient = ReturnType<typeof createApiClient>;

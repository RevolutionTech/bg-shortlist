import { createMiddleware } from "hono/factory";
import type { AccessTokenVerifier, OrganizerClaims } from "./access-token";

export type OrganizerVariables = { organizerClaims: OrganizerClaims };

export function createOrganizerOnly(verifyAccessToken: AccessTokenVerifier) {
  return createMiddleware<{ Variables: OrganizerVariables }>(async (c, next) => {
    const [scheme, accessToken] = (c.req.header("Authorization") ?? "").split(" ");
    const claims = scheme === "Bearer" && accessToken ? await verifyAccessToken(accessToken) : null;
    if (!claims) return c.json({ error: "Sign in to continue." as const }, 401);
    c.set("organizerClaims", claims);
    await next();
  });
}

import { type JWTPayload, type JWTVerifyGetKey, jwtVerify } from "jose";

export type OrganizerClaims = JWTPayload & { sub: string; email?: string };

/** Returns the claims of a valid organizer token, or null for any other token. */
export type AccessTokenVerifier = (accessToken: string) => Promise<OrganizerClaims | null>;

export function createAccessTokenVerifier(options: {
  getKey: JWTVerifyGetKey;
  algorithms: string[];
}): AccessTokenVerifier {
  return async (accessToken) => {
    try {
      const { payload } = await jwtVerify(accessToken, options.getKey, {
        audience: "authenticated",
        algorithms: options.algorithms,
      });
      if (payload.role !== "authenticated" || typeof payload.sub !== "string") return null;
      return payload as OrganizerClaims;
    } catch {
      return null;
    }
  };
}

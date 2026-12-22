import type { AccessTokenVerifier } from "./access-token";

/**
 * The Supabase project has other users, such as those of where-to-play. Their tokens are valid
 * but they are not the organizer, so they get the same answer as a missing token.
 */
export function onlyOrganizerUser(
  verifyAccessToken: AccessTokenVerifier,
  organizerUserId: string,
): AccessTokenVerifier {
  return async (accessToken) => {
    const claims = await verifyAccessToken(accessToken);
    return claims?.sub === organizerUserId ? claims : null;
  };
}

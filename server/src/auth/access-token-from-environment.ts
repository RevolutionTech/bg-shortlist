import { createRemoteJWKSet } from "jose";
import { type AccessTokenVerifier, createAccessTokenVerifier } from "./access-token";

/**
 * Hosted Supabase signs tokens with an asymmetric key and publishes the public keys. The local
 * Supabase CLI signs with a shared secret and publishes no keys, so a set secret selects that
 * mode. Never set the secret in production.
 */
export function createAccessTokenVerifierFromEnvironment(
  environment: NodeJS.ProcessEnv,
): AccessTokenVerifier {
  const jwtSecret = environment.SUPABASE_JWT_SECRET;
  if (jwtSecret) {
    const secretKey = new TextEncoder().encode(jwtSecret);
    return createAccessTokenVerifier({ getKey: async () => secretKey, algorithms: ["HS256"] });
  }

  const supabaseUrl = environment.SUPABASE_URL;
  if (!supabaseUrl) {
    throw new Error(
      "SUPABASE_URL is not set. For local development, copy server/.env.example to server/.env.",
    );
  }
  const publicKeys = createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`));
  return createAccessTokenVerifier({
    getKey: publicKeys,
    algorithms: ["ES256", "RS256", "EdDSA"],
  });
}

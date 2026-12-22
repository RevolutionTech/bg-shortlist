import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { createAccessTokenVerifierFromEnvironment } from "./access-token-from-environment";

const LOCAL_SECRET = "a-local-secret-with-at-least-32-characters";

async function signWithSecret(secret: string, claims: Record<string, unknown>) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("user-1")
    .setAudience("authenticated")
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secret));
}

describe("access token from the local Supabase secret", () => {
  const verify = createAccessTokenVerifierFromEnvironment({ SUPABASE_JWT_SECRET: LOCAL_SECRET });

  it("accepts a token that the secret signed", async () => {
    const token = await signWithSecret(LOCAL_SECRET, { role: "authenticated", email: "a@b.test" });
    expect(await verify(token)).toMatchObject({ sub: "user-1", email: "a@b.test" });
  });

  it("rejects a token that another secret signed", async () => {
    const token = await signWithSecret("another-secret-with-at-least-32-chars!!", {
      role: "authenticated",
    });
    expect(await verify(token)).toBeNull();
  });

  it("rejects a token for the anon role, like the public API key", async () => {
    const token = await signWithSecret(LOCAL_SECRET, { role: "anon" });
    expect(await verify(token)).toBeNull();
  });
});

describe("access token from published public keys", () => {
  it("rejects a token that uses a shared secret, even when the secret is the public key", async () => {
    const { publicKey } = await generateKeyPair("ES256");
    const publicKeyText = JSON.stringify(await exportJWK(publicKey));
    const verify = createAccessTokenVerifierFromEnvironment({
      SUPABASE_URL: "http://127.0.0.1:1",
    });
    const token = await signWithSecret(publicKeyText, { role: "authenticated" });
    expect(await verify(token)).toBeNull();
  });
});

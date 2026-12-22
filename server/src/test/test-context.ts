import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWK, SignJWT } from "jose";
import { createApp } from "../app";
import { createAccessTokenVerifier } from "../auth/access-token";
import { createDatabase } from "../db/client";
import { participants, shortlistGames, shortlists, votes } from "../db/schema";
import type { ParticipantSummary, ShortlistView } from "../shortlists/participant-api";
import { testDatabaseUrl } from "./database";

export const ORGANIZER_USER_ID = "11111111-1111-4111-8111-111111111111";
export const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";

export const FAR_FUTURE_DATE = "2999-12-31";
export const LONG_PAST_DATE = "2000-01-02";

export type SeedGame = { bggId: number; isActive?: boolean };

export type SeedShortlist = {
  status?: "draft" | "open";
  /** A shortlist is Past when it is Open and its end date has gone by. */
  endDate?: string;
  games?: SeedGame[];
};

export const CATAN = 13;
export const CARCASSONNE = 822;
export const AZUL = 230802;

/** A device token as a browser would make it: random, and at least 32 characters. */
export function newDeviceToken() {
  return randomUUID().replaceAll("-", "");
}

/** A database, an app that trusts a key pair made for this test run, and seed helpers. */
export async function createTestContext(options: { databaseUrl?: string } = {}) {
  const db = createDatabase(options.databaseUrl ?? testDatabaseUrl());
  const organizerKeys = await generateKeyPair("ES256");
  const strangerKeys = await generateKeyPair("ES256");
  const publicJwk: JWK = { ...(await exportJWK(organizerKeys.publicKey)), kid: "test-key" };
  const verifyAccessToken = createAccessTokenVerifier({
    getKey: createLocalJWKSet({ keys: [publicJwk] }),
    algorithms: ["ES256"],
  });
  const app = createApp({ db, verifyAccessToken, organizerUserId: ORGANIZER_USER_ID });

  async function signToken(
    claims: { role?: string; email?: string },
    options: { signWithUnknownKey?: boolean; subject?: string } = {},
  ) {
    const key = options.signWithUnknownKey ? strangerKeys.privateKey : organizerKeys.privateKey;
    return new SignJWT({ role: "authenticated", ...claims })
      .setProtectedHeader({ alg: "ES256", kid: "test-key" })
      .setSubject(options.subject ?? ORGANIZER_USER_ID)
      .setAudience("authenticated")
      .setExpirationTime("1h")
      .sign(key);
  }

  async function clearShortlistData() {
    await db.execute(sql`truncate bg_shortlist.shortlists, bg_shortlist.saved_filters cascade`);
  }

  async function seedShortlist(seed: SeedShortlist = {}) {
    const [shortlist] = await db
      .insert(shortlists)
      .values({
        name: "Friday game night",
        startDate: "2000-01-01",
        endDate: seed.endDate ?? FAR_FUTURE_DATE,
        status: seed.status ?? "open",
        filterDefinition: {},
      })
      .returning();
    if (!shortlist) throw new Error("Seeding the shortlist failed.");
    const games = seed.games ?? [{ bggId: CATAN }, { bggId: CARCASSONNE }];
    if (games.length > 0) {
      await db.insert(shortlistGames).values(
        games.map((game) => ({
          shortlistId: shortlist.id,
          bggId: game.bggId,
          isActive: game.isActive ?? true,
          addedBy: "filter" as const,
        })),
      );
    }
    return { id: shortlist.id, shareToken: shortlist.shareToken };
  }

  async function seedParticipant(
    shortlistId: string,
    seed: { name: string; color: string; deviceToken?: string },
  ) {
    const [participant] = await db
      .insert(participants)
      .values({
        shortlistId,
        name: seed.name,
        color: seed.color,
        deviceToken: seed.deviceToken ?? newDeviceToken(),
      })
      .returning();
    if (!participant) throw new Error("Seeding the participant failed.");
    return participant;
  }

  async function seedVote(participantId: string, bggId: number, vote: 1 | -1 = 1) {
    await db.insert(votes).values({ participantId, bggId, vote });
  }

  function request(
    path: string,
    options: { method?: string; deviceToken?: string; body?: unknown } = {},
  ) {
    return app.request(path, {
      method: options.method ?? "GET",
      headers: {
        ...(options.deviceToken ? { "X-Device-Token": options.deviceToken } : {}),
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  }

  return {
    db,
    app,
    request,
    signToken,
    clearShortlistData,
    seedShortlist,
    seedParticipant,
    seedVote,
    close: () => db.$client.end(),
  };
}

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;

export type VisibleShortlist = Extract<ShortlistView, { status: "open" | "past" }>;

export async function readVisibleShortlist(response: Response) {
  return (await response.json()) as VisibleShortlist;
}

export async function readParticipant(response: Response) {
  return (await response.json()) as ParticipantSummary;
}

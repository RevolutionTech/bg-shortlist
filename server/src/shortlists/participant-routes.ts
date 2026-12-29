import { Hono } from "hono";
import { validator } from "hono/validator";
import type { Database } from "../db/client";
import { PARTICIPANT_COLORS, type ParticipantColor } from "../db/palette";
import {
  getSharedGameDetails,
  getShortlist,
  joinShortlist,
  renameParticipant,
  setVote,
} from "./participant-api";

const MAX_NAME_LENGTH = 40;
const DEVICE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9]{1,100}$/;

export type ParticipantRoutesDependencies = { db: Database };

const shareTokenValidator = validator("param", (params, c) => {
  const shareToken = params.shareToken ?? "";
  if (!SHARE_TOKEN_PATTERN.test(shareToken)) {
    return c.json({ error: "Shortlist not found." as const }, 404);
  }
  return { shareToken };
});

const requiredDeviceTokenValidator = validator("header", (headers, c) => {
  const deviceToken = headers["x-device-token"] ?? "";
  if (!DEVICE_TOKEN_PATTERN.test(deviceToken)) {
    return c.json(
      { error: "Send X-Device-Token with 32 to 128 letters, digits, - or _." as const },
      400,
    );
  }
  // The key is the header name, so the typed client sends the header under its real name.
  return { "x-device-token": deviceToken };
});

const optionalDeviceTokenValidator = validator("header", (headers, c) => {
  const deviceToken = headers["x-device-token"];
  if (deviceToken === undefined) return {};
  if (!DEVICE_TOKEN_PATTERN.test(deviceToken)) {
    return c.json(
      { error: "X-Device-Token must have 32 to 128 letters, digits, - or _." as const },
      400,
    );
  }
  return { "x-device-token": deviceToken };
});

function readName(body: unknown): string | null {
  const rawName = (body as { name?: unknown } | null)?.name;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  const length = [...name].length;
  return length < 1 || length > MAX_NAME_LENGTH ? null : name;
}

const NAME_ERROR = `Give a name of 1 to ${MAX_NAME_LENGTH} characters.` as const;

const nameBodyValidator = validator("json", async (body: unknown, c) => {
  const name = readName(body);
  if (name === null) return c.json({ error: NAME_ERROR }, 400);
  return { name };
});

type JoinBody = { name: string; preferredColor?: ParticipantColor | null };

const joinBodyValidator = validator("json", async (body: unknown, c) => {
  const name = readName(body);
  if (name === null) return c.json({ error: NAME_ERROR }, 400);
  const rawColor = (body as { preferredColor?: unknown } | null)?.preferredColor;
  if (rawColor === undefined || rawColor === null)
    return { name, preferredColor: null } as JoinBody;
  if (!PARTICIPANT_COLORS.includes(rawColor as ParticipantColor)) {
    return c.json({ error: "Give a color from the palette." as const }, 400);
  }
  return { name, preferredColor: rawColor as ParticipantColor } as JoinBody;
});

const voteValidator = validator("json", (body: unknown, c) => {
  const vote = (body as { vote?: unknown } | null)?.vote;
  if (vote !== 1 && vote !== -1 && vote !== null) {
    return c.json({ error: "Send vote as 1, -1 or null." as const }, 400);
  }
  return { vote: vote as 1 | -1 | null };
});

// One validator for all path parameters of the route: when a route has two validators for the
// same target, only the last one's result reaches the handler.
const gameParamsValidator = validator("param", (params, c) => {
  const shareToken = params.shareToken ?? "";
  if (!SHARE_TOKEN_PATTERN.test(shareToken)) {
    return c.json({ error: "Shortlist not found." as const }, 404);
  }
  const bggId = Number(params.bggId);
  if (!Number.isSafeInteger(bggId) || bggId < 1 || bggId > 2_147_483_647) {
    return c.json({ error: "Give a BGG ID." as const }, 400);
  }
  return { shareToken, bggId };
});

const NOT_FOUND = { error: "Shortlist not found." as const };

export function createParticipantRoutes({ db }: ParticipantRoutesDependencies) {
  return new Hono()
    .get("/:shareToken", shareTokenValidator, optionalDeviceTokenValidator, async (c) => {
      const { shareToken } = c.req.valid("param");
      const deviceToken = c.req.valid("header")["x-device-token"] ?? null;
      const view = await getShortlist(db, shareToken, deviceToken);
      return view ? c.json(view, 200) : c.json(NOT_FOUND, 404);
    })
    .post(
      "/:shareToken/participant",
      shareTokenValidator,
      requiredDeviceTokenValidator,
      joinBodyValidator,
      async (c) => {
        const { shareToken } = c.req.valid("param");
        const deviceToken = c.req.valid("header")["x-device-token"];
        const { name, preferredColor } = c.req.valid("json");
        const participant = await joinShortlist(
          db,
          shareToken,
          deviceToken,
          name,
          preferredColor ?? null,
        );
        return participant ? c.json(participant, 200) : c.json(NOT_FOUND, 404);
      },
    )
    .patch(
      "/:shareToken/participant",
      shareTokenValidator,
      requiredDeviceTokenValidator,
      nameBodyValidator,
      async (c) => {
        const { shareToken } = c.req.valid("param");
        const deviceToken = c.req.valid("header")["x-device-token"];
        const { name } = c.req.valid("json");
        const participant = await renameParticipant(db, shareToken, deviceToken, name);
        return participant ? c.json(participant, 200) : c.json(NOT_FOUND, 404);
      },
    )
    .get("/:shareToken/games/:bggId", gameParamsValidator, async (c) => {
      const { shareToken, bggId } = c.req.valid("param");
      const details = await getSharedGameDetails(db, shareToken, bggId);
      return details ? c.json(details, 200) : c.json(NOT_FOUND, 404);
    })
    .put(
      "/:shareToken/games/:bggId/vote",
      gameParamsValidator,
      requiredDeviceTokenValidator,
      voteValidator,
      async (c) => {
        const { shareToken, bggId } = c.req.valid("param");
        const deviceToken = c.req.valid("header")["x-device-token"];
        const { vote } = c.req.valid("json");
        const changed = await setVote(db, shareToken, deviceToken, bggId, vote);
        return changed ? c.json({ vote }, 200) : c.json(NOT_FOUND, 404);
      },
    );
}

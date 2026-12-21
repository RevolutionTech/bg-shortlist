import { Hono } from "hono";
import { validator } from "hono/validator";
import type { Database } from "../db/client";
import { PARTICIPANT_COLORS, type ParticipantColor } from "../db/palette";
import { getShortlist, joinShortlist, renameParticipant, setInterest } from "./participant-api";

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

const nameBodyValidator = validator("json", async (body: unknown, c) => {
  const name =
    typeof (body as { name?: unknown })?.name === "string"
      ? (body as { name: string }).name.trim()
      : "";
  const length = [...name].length;
  if (length < 1 || length > MAX_NAME_LENGTH) {
    return c.json({ error: `Give a name of 1 to ${MAX_NAME_LENGTH} characters.` as const }, 400);
  }
  return { name };
});

type JoinBody = { name: string; preferredColor?: ParticipantColor | null };

const joinBodyValidator = validator("json", async (body: unknown, c) => {
  const rawName = (body as { name?: unknown } | null)?.name;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  const length = [...name].length;
  if (length < 1 || length > MAX_NAME_LENGTH) {
    return c.json({ error: `Give a name of 1 to ${MAX_NAME_LENGTH} characters.` as const }, 400);
  }
  const rawColor = (body as { preferredColor?: unknown } | null)?.preferredColor;
  if (rawColor === undefined || rawColor === null)
    return { name, preferredColor: null } as JoinBody;
  if (!PARTICIPANT_COLORS.includes(rawColor as ParticipantColor)) {
    return c.json({ error: "Give a color from the palette." as const }, 400);
  }
  return { name, preferredColor: rawColor as ParticipantColor } as JoinBody;
});

const interestValidator = validator("json", (body: unknown, c) => {
  const interested = (body as { interested?: unknown })?.interested;
  if (typeof interested !== "boolean") {
    return c.json({ error: "Send interested as true or false." as const }, 400);
  }
  return { interested };
});

// One validator for all path parameters of the route: when a route has two validators for the
// same target, only the last one's result reaches the handler.
const interestParamsValidator = validator("param", (params, c) => {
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
    .put(
      "/:shareToken/interests/:bggId",
      interestParamsValidator,
      requiredDeviceTokenValidator,
      interestValidator,
      async (c) => {
        const { shareToken, bggId } = c.req.valid("param");
        const deviceToken = c.req.valid("header")["x-device-token"];
        const { interested } = c.req.valid("json");
        const changed = await setInterest(db, shareToken, deviceToken, bggId, interested);
        return changed ? c.json({ interested }, 200) : c.json(NOT_FOUND, 404);
      },
    );
}

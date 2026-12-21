import { PARTICIPANT_COLORS, type ParticipantColor } from "@bg-shortlist/server/db/palette";

const STORAGE_KEY = "bg-shortlist.participant";
const DEVICE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;
const DEVICE_TOKEN_BYTES = 32;

/** What this browser remembers about its participant. It is the same on every shortlist. */
export type LocalParticipant = {
  /** Proves to the server that a request comes from the same browser. Never shown. */
  deviceToken: string;
  name: string | null;
  /** The color of the last join or rename. The next join asks for it again. */
  color: ParticipantColor | null;
};

function createDeviceToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(DEVICE_TOKEN_BYTES));
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function parse(text: string | null): Partial<LocalParticipant> {
  if (!text) return {};
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null) return {};
    const { deviceToken, name, color } = value as Record<string, unknown>;
    return {
      deviceToken:
        typeof deviceToken === "string" && DEVICE_TOKEN_PATTERN.test(deviceToken)
          ? deviceToken
          : undefined,
      name: typeof name === "string" && name.trim() !== "" ? name : null,
      color: PARTICIPANT_COLORS.find((candidate) => candidate === color) ?? null,
    };
  } catch {
    return {};
  }
}

function readText() {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeText(text: string) {
  try {
    window.localStorage.setItem(STORAGE_KEY, text);
  } catch {
    // Safari in private mode refuses to store. The person then joins again on the next visit.
  }
}

// Used only when the browser refuses to store, so one page load keeps one device token.
let tokenOfThisPageLoad: string | null = null;

/** Reads the stored participant. Makes and stores the device token on the first call. */
export function readLocalParticipant(): LocalParticipant {
  const stored = parse(readText());
  tokenOfThisPageLoad ??= createDeviceToken();
  const deviceToken = stored.deviceToken ?? tokenOfThisPageLoad;
  const participant: LocalParticipant = {
    deviceToken,
    name: stored.name ?? null,
    color: stored.color ?? null,
  };
  if (stored.deviceToken === undefined) writeText(JSON.stringify(participant));
  return participant;
}

/** Keeps the name and color that a join or a rename returned. */
export function saveLocalParticipant(changes: { name: string; color: ParticipantColor }) {
  writeText(JSON.stringify({ ...readLocalParticipant(), ...changes }));
}

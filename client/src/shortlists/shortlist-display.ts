import type { ShortlistPhase } from "@/lib/shortlist-queries";

export const PHASE_LABELS: Record<ShortlistPhase, string> = {
  draft: "Draft",
  open: "Open",
  past: "Past",
};

/** Today in the browser's time zone, as `YYYY-MM-DD`. */
export function todayAsDate(now = new Date()) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// A date has no time zone. Reading its parts avoids a shift by the browser's offset.
function formatDate(date: string, options: Intl.DateTimeFormatOptions) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    ...options,
  });
}

/** "Fri, May 1, 2999" for one day, or "May 1 – May 2, 2999" for several days. */
export function dateRangeText(startDate: string, endDate: string) {
  if (startDate === endDate) {
    return formatDate(startDate, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
  const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
  const start = formatDate(
    startDate,
    sameYear
      ? { month: "short", day: "numeric" }
      : { month: "short", day: "numeric", year: "numeric" },
  );
  const end = formatDate(endDate, { month: "short", day: "numeric", year: "numeric" });
  return `${start} – ${end}`;
}

export const shareLinkFor = (shareToken: string) => `${window.location.origin}/s/${shareToken}`;

export const gamesText = (count: number) => `${count} ${count === 1 ? "game" : "games"}`;
export const peopleText = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

/** The message for a refusal of the shortlist routes, or a general one. */
export function describeShortlistError(code: string | null, body: unknown): string {
  const details = body as { count?: number } | null;
  switch (code) {
    case "too_many_games":
      return `Narrow the filter: it matches ${details?.count ?? "too many"} games. A shortlist holds at most 500.`;
    case "shortlist_past":
      return "This shortlist is over. You cannot change it.";
    case "end_before_start":
      return "The end date must not be before the start date.";
    case "already_open":
      return "This shortlist is already open.";
    case "already_in_shortlist":
      return "This game is already in the shortlist.";
    case "not_found":
      return "This shortlist does not exist any more.";
    case "unknown_filter":
      return "The saved filter does not exist any more.";
    case "invalid_request":
      return "Check the name and the dates.";
    default:
      return "Something went wrong. Try again.";
  }
}

const MAX_NAME_LENGTH = 100;

/** The name of a shortlist that the organizer did not name: "The cafe · Fri, May 1, 2999". */
export function generatedShortlistName(details: {
  location: string | null;
  startDate: string;
  endDate: string;
}) {
  if (details.startDate === "" || details.endDate === "") return "";
  const dates = dateRangeText(details.startDate, details.endDate);
  const separator = " · ";
  // A location can be longer than a name.
  const location = [...(details.location ?? "").trim()]
    .slice(0, MAX_NAME_LENGTH - separator.length - dates.length)
    .join("")
    .trim();
  return location === "" ? dates : `${location}${separator}${dates}`;
}

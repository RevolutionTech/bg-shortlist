const MINUTE_MILLISECONDS = 60_000;
const HOUR_MILLISECONDS = 60 * MINUTE_MILLISECONDS;
const DAY_MILLISECONDS = 24 * HOUR_MILLISECONDS;

const formatter = new Intl.RelativeTimeFormat("en", { numeric: "always" });

/** Text such as "3 hours ago". The unit is the largest one that fits at least once. */
export function formatRelativeTime(isoTime: string, now: number = Date.now()) {
  const elapsed = Math.max(0, now - Date.parse(isoTime));
  if (elapsed < MINUTE_MILLISECONDS) return "less than a minute ago";
  if (elapsed < HOUR_MILLISECONDS) {
    return formatter.format(-Math.floor(elapsed / MINUTE_MILLISECONDS), "minute");
  }
  if (elapsed < DAY_MILLISECONDS) {
    return formatter.format(-Math.floor(elapsed / HOUR_MILLISECONDS), "hour");
  }
  return formatter.format(-Math.floor(elapsed / DAY_MILLISECONDS), "day");
}

/** The exact time in the time zone of the browser. */
export function formatExactTime(isoTime: string) {
  return new Date(isoTime).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

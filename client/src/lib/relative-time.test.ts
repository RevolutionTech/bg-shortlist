import { describe, expect, it } from "vitest";
import { formatRelativeTime } from "./relative-time";

const NOW = Date.parse("2026-06-10T12:00:00Z");
const ago = (milliseconds: number) => new Date(NOW - milliseconds).toISOString();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatRelativeTime", () => {
  it("says less than a minute for a time under one minute ago", () => {
    expect(formatRelativeTime(ago(59_000), NOW)).toBe("less than a minute ago");
  });

  it("counts whole minutes under one hour", () => {
    expect(formatRelativeTime(ago(MINUTE), NOW)).toBe("1 minute ago");
    expect(formatRelativeTime(ago(59 * MINUTE + 59_000), NOW)).toBe("59 minutes ago");
  });

  it("counts whole hours under one day", () => {
    expect(formatRelativeTime(ago(3 * HOUR + 20 * MINUTE), NOW)).toBe("3 hours ago");
  });

  it("counts whole days from one day", () => {
    expect(formatRelativeTime(ago(DAY), NOW)).toBe("1 day ago");
    expect(formatRelativeTime(ago(10 * DAY), NOW)).toBe("10 days ago");
  });

  it("does not say a time in the future is in the future, because clocks differ a little", () => {
    expect(formatRelativeTime(ago(-5_000), NOW)).toBe("less than a minute ago");
  });
});

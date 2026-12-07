import { describe, expect, it } from "vitest";
import { formatRelative } from "./format";

describe("formatRelative", () => {
  const now = new Date("2026-12-16T04:00:00Z"); // 12:00 in Malaysia
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const MIN = 60_000, HOUR = 60 * MIN;

  it("names recent moments in minutes and hours", () => {
    expect(formatRelative(ago(30_000), now)).toBe("just now");
    expect(formatRelative(ago(MIN), now)).toBe("1 minute ago");
    expect(formatRelative(ago(5 * MIN), now)).toBe("5 minutes ago");
    expect(formatRelative(ago(HOUR), now)).toBe("1 hour ago");
    expect(formatRelative(ago(2 * HOUR), now)).toBe("2 hours ago");
    expect(formatRelative(ago(23 * HOUR), now).endsWith("hours ago")).toBe(true);
  });

  it("counts Malaysian calendar days past a day", () => {
    expect(formatRelative(new Date("2026-12-14T17:00:00Z"), now)).toBe("Yesterday"); // 15 Dec 01:00 MYT
    expect(formatRelative(new Date("2026-12-14T15:00:00Z"), now)).toBe("2 days ago"); // 14 Dec 23:00 MYT
    expect(formatRelative(ago(14 * 24 * HOUR), now)).toBe("14 days ago");
  });

  it("accepts ISO strings and treats a future time as now", () => {
    expect(formatRelative(ago(5 * MIN).toISOString(), now)).toBe("5 minutes ago");
    expect(formatRelative(new Date(now.getTime() + HOUR), now)).toBe("just now");
  });
});

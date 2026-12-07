import { describe, expect, it } from "vitest";
import type { FailedJobDto, PlatformFirmDto, PlatformTicketSummaryDto, PlatformUsageDto } from "./dto";
import { cumulativeSpend, dailySeries, describeBrowser, platformAlerts, setupDone, ticketAge, ticketSla } from "./platform";

const now = new Date("2026-12-16T04:00:00Z"); // 16 Dec, noon in Malaysia
const DAY = 86_400_000, HOUR = 3_600_000;
const ago = (ms: number) => new Date(now.getTime() - ms);

const usage = (over: Partial<PlatformUsageDto> = {}): PlatformUsageDto => ({
  month: "2026-12", total: { micros: 30, input: 0, cached: 0, output: 0 }, projectedMicros: 62, budgetMicros: 100, budgetPct: 30,
  firms: [
    { orgId: "a", companyName: "Alpha", allowanceMicros: 20, allowancePct: 85, micros: 17, input: 0, cached: 0, output: 0, byModel: [],
      byDay: [{ day: "2026-12-01", micros: 10 }, { day: "2026-12-16", micros: 7 }] },
    { orgId: "b", companyName: "Beta", allowanceMicros: 20, allowancePct: 65, micros: 13, input: 0, cached: 0, output: 0, byModel: [],
      byDay: [{ day: "2026-12-01", micros: 3 }, { day: "2026-12-10", micros: 10 }] },
  ],
  ...over,
});
const setup = { companyDetails: true, sstRate: true, vendor: false, lead: false, quotationSent: false };
const firm = (over: Partial<PlatformFirmDto>): PlatformFirmDto => ({
  id: "f", companyName: "Firm", state: "active", members: 1, lastActivityAt: now, ownerInvite: null, createdAt: ago(60 * DAY), deleteAt: null, setup, ...over,
});
const ticket = (over: Partial<PlatformTicketSummaryDto>): PlatformTicketSummaryDto => ({
  id: "t", number: "TKT-0001", title: "Broken", status: "open", source: "app", raisedByName: "Ann", createdAt: ago(3 * DAY), lastMessageAt: ago(2 * DAY),
  orgId: "a", companyName: "Alpha", ...over,
});
const job = (over: Partial<FailedJobDto>): FailedJobDto => ({ id: "j", orgId: "a", companyName: "Alpha", type: "mail.send", attempts: 8, lastError: "x", failedAt: ago(HOUR), ...over });

describe("cumulativeSpend", () => {
  it("adds firms' days into a running total, then projects a straight line to month-end", () => {
    const days = cumulativeSpend(usage(), now);
    expect(days).toHaveLength(31);
    expect(days[0]).toEqual({ day: "2026-12-01", micros: 13, projected: false });
    expect(days[9].micros).toBe(23);
    expect(days[15]).toEqual({ day: "2026-12-16", micros: 30, projected: false });
    expect(days[16].projected).toBe(true);
    expect(days[30]).toEqual({ day: "2026-12-31", micros: 62, projected: true });
  });

  it("shows a past month whole, with nothing projected", () => {
    const days = cumulativeSpend(usage({ month: "2026-11" }), now);
    expect(days).toHaveLength(30);
    expect(days.every((d) => !d.projected)).toBe(true);
  });
});

describe("dailySeries", () => {
  const byDay = usage().firms[0].byDay;

  it("gives one value per day up to today, zero where nothing was spent", () => {
    const series = dailySeries(byDay, "2026-12", now);
    expect(series).toHaveLength(16);
    expect(series[0]).toBe(10);
    expect(series[1]).toBe(0);
    expect(series[15]).toBe(7);
  });

  it("covers a past month whole", () => {
    expect(dailySeries([], "2026-11", now)).toHaveLength(30);
  });
});

describe("platformAlerts", () => {
  it("lists what needs the operator in the agreed order, at most six", () => {
    const alerts = platformAlerts({
      now,
      tickets: [ticket({ id: "old", number: "TKT-0002" }), ticket({ id: "fresh", lastMessageAt: ago(HOUR) }), ticket({ id: "w", status: "waiting" })],
      jobs: [job({ id: "1" }), job({ id: "2", companyName: "Beta", failedAt: ago(10 * 60_000) }), job({ id: "3", type: "concept.render" })],
      usage: usage(),
      firms: [
        firm({ id: "inv", companyName: "Kemas", state: "invited", createdAt: ago(9 * DAY) }),
        firm({ id: "new-inv", state: "invited", createdAt: ago(2 * DAY) }),
        firm({ id: "idle", companyName: "Quiet Co", lastActivityAt: null }),
        firm({ id: "busy", lastActivityAt: ago(DAY) }),
        firm({ id: "sleepy", companyName: "Sleepy", lastActivityAt: ago(20 * DAY) }),
      ],
    });
    expect(alerts.map((a) => a.title)).toEqual([
      "TKT-0002 is waiting on you",
      "2 mail.send jobs failed",
      "1 concept.render job failed",
      "Alpha is at 85% of its AI allowance",
      "Kemas hasn't accepted its invite",
      "Quiet Co has done nothing yet",
    ]);
    expect(alerts[0]).toMatchObject({ tone: "amber", href: "/platform/tickets/a/old", meta: "Alpha · last message 2 days ago" });
    expect(alerts[1]).toMatchObject({ tone: "red", meta: "Latest: Beta · 10 minutes ago" });
    expect(alerts[4]).toMatchObject({ tone: "indigo", meta: "Owner invited 9 days ago", href: "/platform/firms/inv" });
    expect(alerts[5]).toMatchObject({ meta: "No activity since onboarding · 2 of 5 setup steps", href: "/platform/firms/idle" });
  });

  it("names a firm gone quiet, and a firm out of allowance in red", () => {
    const alerts = platformAlerts({
      now, tickets: [], jobs: [],
      usage: usage({ firms: [{ ...usage().firms[0], allowancePct: 104 }] }),
      firms: [firm({ id: "sleepy", companyName: "Sleepy", lastActivityAt: ago(20 * DAY) })],
    });
    expect(alerts).toEqual([
      { tone: "red", title: "Alpha is at 104% of its AI allowance", meta: "VeenBot has stopped for this firm until next month", href: "/platform/usage" },
      { tone: "grey", title: "Sleepy has gone quiet", meta: "Last activity 20 days ago", href: "/platform/firms/sleepy" },
    ]);
  });

  it("is empty when nothing is wrong", () => {
    expect(platformAlerts({ now, tickets: [], jobs: [], usage: usage({ firms: [] }), firms: [firm({})] })).toEqual([]);
  });
});

describe("setupDone", () => {
  it("counts finished setup steps", () => expect(setupDone(setup)).toBe(2));
});

describe("ticketAge", () => {
  it("counts hours up to two days, then days, and flags past 24 hours", () => {
    expect(ticketAge(ago(5 * HOUR), now)).toEqual({ label: "5h", overdue: false });
    expect(ticketAge(ago(24 * HOUR), now)).toEqual({ label: "24h", overdue: false });
    expect(ticketAge(ago(26 * HOUR), now)).toEqual({ label: "26h", overdue: true });
    expect(ticketAge(ago(5 * DAY + 3 * HOUR), now)).toEqual({ label: "5d", overdue: true });
  });

  it("reads a future or just-now message as under an hour", () => {
    expect(ticketAge(new Date(now.getTime() + HOUR), now)).toEqual({ label: "<1h", overdue: false });
  });
});

describe("ticketSla", () => {
  it("counts down 24 hours from the firm's last message while the ticket is open", () => {
    expect(ticketSla("open", ago(5 * HOUR), now)).toEqual({ label: "Reply due in 19h", overdue: false });
    expect(ticketSla("open", ago(23 * HOUR + 30 * 60_000), now)).toEqual({ label: "Reply due in <1h", overdue: false });
    expect(ticketSla("open", ago(26 * HOUR), now)).toEqual({ label: "Overdue by 2h", overdue: true });
    expect(ticketSla("open", ago(24 * HOUR + 10 * 60_000), now)).toEqual({ label: "Overdue by <1h", overdue: true });
    expect(ticketSla("open", ago(3 * DAY), now)).toEqual({ label: "Overdue by 2d", overdue: true });
  });

  it("has no timer when the firm owes the reply or the ticket is closed", () => {
    expect(ticketSla("waiting", ago(30 * HOUR), now)).toBeNull();
    expect(ticketSla("resolved", ago(30 * HOUR), now)).toBeNull();
  });
});

describe("describeBrowser", () => {
  it("reads the browser and system out of a User-Agent", () => {
    expect(describeBrowser("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"))
      .toEqual({ browser: "Chrome 131", os: "Windows" });
    expect(describeBrowser("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.51"))
      .toEqual({ browser: "Edge 131", os: "Windows" });
    expect(describeBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15"))
      .toEqual({ browser: "Safari 17", os: "macOS" });
    expect(describeBrowser("Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0")).toEqual({ browser: "Firefox 121", os: "Linux" });
    expect(describeBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1"))
      .toEqual({ browser: "Safari 17", os: "iOS" });
    expect(describeBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"))
      .toEqual({ browser: "Chrome 131", os: "Android" });
  });

  it("returns empty strings for nothing it recognises", () => {
    expect(describeBrowser("")).toEqual({ browser: "", os: "" });
    expect(describeBrowser("curl/8.4.0")).toEqual({ browser: "", os: "" });
  });
});

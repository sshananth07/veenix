import type { FailedJobDto, PlatformFirmDto, PlatformTicketSummaryDto, PlatformUsageDto, TicketStatus } from "./dto";
import { formatRelative } from "./format";
import { mytMonth, toDateInput } from "./time";

const DAY = 86_400_000;

export const setupDone = (setup: PlatformFirmDto["setup"]) => Object.values(setup).filter(Boolean).length;

/** Days in a "YYYY-MM" month, and how many have started in Malaysia (all of them for a past month). */
function monthSpan(month: string, now: Date) {
  const [y, m] = month.split("-").map(Number);
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { length, today: month === mytMonth(now) ? Number(toDateInput(now).slice(8)) : length };
}

/** One firm's spend per day from the 1st to today, zero where nothing was spent, for a sparkline. */
export function dailySeries(byDay: { day: string; micros: number }[], month: string, now: Date = new Date()) {
  const perDay = new Map(byDay.map((d) => [d.day, d.micros]));
  return Array.from({ length: monthSpan(month, now).today }, (_, i) => perDay.get(`${month}-${String(i + 1).padStart(2, "0")}`) ?? 0);
}

/**
 * The month's running AI spend across firms, one entry per Malaysian day. Days after today carry a straight
 * line from today's total to the month-end projection, so the chart shows where the month is heading.
 */
export function cumulativeSpend(usage: PlatformUsageDto, now: Date = new Date()) {
  const { length, today } = monthSpan(usage.month, now);
  const perDay = new Map<string, number>();
  for (const f of usage.firms) for (const d of f.byDay) perDay.set(d.day, (perDay.get(d.day) ?? 0) + d.micros);

  const days: { day: string; micros: number; projected: boolean }[] = [];
  let total = 0;
  for (let d = 1; d <= length; d++) {
    const day = `${usage.month}-${String(d).padStart(2, "0")}`;
    if (d <= today) {
      total += perDay.get(day) ?? 0;
      days.push({ day, micros: total, projected: false });
    } else {
      days.push({ day, micros: Math.round(total + ((usage.projectedMicros - total) * (d - today)) / (length - today)), projected: true });
    }
  }
  return days;
}

/** How long a ticket has gone without a message: hours up to two days, then days. Overdue past 24 hours. */
export function ticketAge(lastMessageAt: Date | string, now: Date = new Date()) {
  const ms = now.getTime() - new Date(lastMessageAt).getTime();
  const hours = Math.floor(ms / (DAY / 24));
  return { label: hours < 1 ? "<1h" : hours < 48 ? `${hours}h` : `${Math.floor(hours / 24)}d`, overdue: ms > DAY };
}

/** The reply clock: 24 hours from the firm's last message while it is open. No clock once the firm owes the reply or it is resolved. */
export function ticketSla(status: TicketStatus, lastFirmMessageAt: Date | string, now: Date = new Date()) {
  if (status !== "open") return null;
  const left = new Date(lastFirmMessageAt).getTime() + DAY - now.getTime();
  const hours = Math.floor(Math.abs(left) / (DAY / 24));
  const span = hours < 1 ? "<1h" : hours < 48 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
  return left >= 0 ? { label: `Reply due in ${span}`, overdue: false } : { label: `Overdue by ${span}`, overdue: true };
}

/** The browser and system named in a User-Agent, for a support ticket. Empty when it is not a browser we know. */
export function describeBrowser(userAgent: string) {
  const ua = userAgent;
  const pick = (re: RegExp) => ua.match(re)?.[1];
  const found: [string, string | undefined][] = [
    ["Edge", pick(/Edg(?:e|A|iOS)?\/(\d+)/)], ["Opera", pick(/OPR\/(\d+)/)], ["Firefox", pick(/(?:Firefox|FxiOS)\/(\d+)/)],
    ["Chrome", pick(/(?:Chrome|CriOS)\/(\d+)/)], ["Safari", /Safari\//.test(ua) ? pick(/Version\/(\d+)/) : undefined],
  ];
  const hit = found.find(([, v]) => v);
  const os = /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux|X11/.test(ua) ? "Linux" : "";
  return hit ? { browser: `${hit[0]} ${hit[1]}`, os } : { browser: "", os: "" };
}

export type PlatformAlert = { tone: "red" | "amber" | "indigo" | "grey"; title: string; meta: string; href: string };

const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** What needs the operator, most urgent kind first, at most six. Each item links to where it's fixed. */
export function platformAlerts(x: {
  tickets: PlatformTicketSummaryDto[]; jobs: FailedJobDto[]; usage: PlatformUsageDto; firms: PlatformFirmDto[]; now?: Date;
}): PlatformAlert[] {
  const now = x.now ?? new Date();
  const older = (d: Date | string, days: number) => now.getTime() - new Date(d).getTime() > days * DAY;
  const since = (d: Date | string) => formatRelative(d, now).toLowerCase();
  const alerts: PlatformAlert[] = [];

  for (const t of x.tickets.filter((t) => t.status === "open" && older(t.lastMessageAt, 1))) {
    alerts.push({ tone: "amber", title: `${t.number} is waiting on you`, meta: `${t.companyName} · last message ${since(t.lastMessageAt)}`, href: `/platform/tickets/${t.orgId}/${t.id}` });
  }

  // One line per job type: eleven failures of one job are one problem, and shouldn't push everything else off the list.
  const byType = new Map<string, FailedJobDto[]>();
  for (const j of x.jobs) byType.set(j.type, [...(byType.get(j.type) ?? []), j]);
  for (const [type, jobs] of byType) {
    const latest = jobs.reduce((a, b) => (new Date(b.failedAt) > new Date(a.failedAt) ? b : a));
    alerts.push({ tone: "red", title: `${n(jobs.length, `${type} job`)} failed`, meta: `Latest: ${latest.companyName} · ${since(latest.failedAt)}`, href: "/platform/jobs" });
  }

  for (const f of x.usage.firms.filter((f) => f.allowancePct >= 80)) {
    const stopped = f.allowancePct >= 100;
    alerts.push({
      tone: stopped ? "red" : "amber", title: `${f.companyName} is at ${f.allowancePct}% of its AI allowance`,
      meta: stopped ? "VeenBot has stopped for this firm until next month" : "VeenBot stops at 100%", href: "/platform/usage",
    });
  }

  for (const f of x.firms.filter((f) => f.state === "invited" && older(f.createdAt, 7))) {
    alerts.push({ tone: "indigo", title: `${f.companyName} hasn't accepted its invite`, meta: `Owner invited ${since(f.createdAt)}`, href: `/platform/firms/${f.id}` });
  }

  for (const f of x.firms.filter((f) => f.state === "active" && (!f.lastActivityAt || older(f.lastActivityAt, 14)))) {
    alerts.push(f.lastActivityAt
      ? { tone: "grey", title: `${f.companyName} has gone quiet`, meta: `Last activity ${since(f.lastActivityAt)}`, href: `/platform/firms/${f.id}` }
      : { tone: "grey", title: `${f.companyName} has done nothing yet`, meta: `No activity since onboarding · ${setupDone(f.setup)} of 5 setup steps`, href: `/platform/firms/${f.id}` });
  }

  return alerts.slice(0, 6);
}

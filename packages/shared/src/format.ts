import type { Sen } from "./money";
import { daysBetween, MY_TZ, mytStartOfDay } from "./time";

/** Whole ringgit, for totals and KPIs: "RM 1,235". Breakdowns, documents and unit prices use formatMoney2. */
export function formatCurrency(sen: Sen): string {
  return "RM " + new Intl.NumberFormat("en-MY", { maximumFractionDigits: 0 }).format(Math.round(sen / 100) || 0);
}

/** Always two decimals: "RM 1,200.00". */
export function formatMoney2(sen: Sen): string {
  return "RM " + new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(sen / 100);
}

export function formatNumber(value: number, maxFractionDigits = 2): string {
  return new Intl.NumberFormat("en-MY", { maximumFractionDigits: maxFractionDigits }).format(value);
}

/** "RM 100k – 200k": compact enough for a table cell. Inputs are sen. */
export function formatBudget(minSen: Sen | null | undefined, maxSen: Sen | null | undefined): string | null {
  const short = (sen: number) => {
    const n = sen / 100;
    const trim = (v: number) => String(Math.round(v * 10) / 10);
    return n >= 1_000_000 ? `${trim(n / 1_000_000)}m` : n >= 1000 ? `${trim(n / 1000)}k` : String(n);
  };
  if (minSen != null && maxSen != null) return `RM ${short(minSen)} – ${short(maxSen)}`;
  if (minSen != null) return `From RM ${short(minSen)}`;
  if (maxSen != null) return `Up to RM ${short(maxSen)}`;
  return null;
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "-";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-MY", { timeZone: MY_TZ, year: "numeric", month: "short", day: "numeric" }).format(d);
}

export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return "-";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: MY_TZ,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;

/** "5 minutes ago", "Yesterday", "14 days ago". Past a day it counts Malaysian calendar days. Pair with formatDateTime for the exact time. */
export function formatRelative(value: Date | string, now: Date = new Date()): string {
  const d = typeof value === "string" ? new Date(value) : value;
  const ms = now.getTime() - d.getTime();
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return plural(Math.floor(ms / 60_000), "minute");
  if (ms < 86_400_000) return plural(Math.floor(ms / 3_600_000), "hour");
  const days = daysBetween(mytStartOfDay(d), mytStartOfDay(now));
  return days === 1 ? "Yesterday" : plural(days, "day");
}

/** The invoice's bank transfer instruction, from the firm's Settings. Null until an account number is saved. */
export function bankTransferLine(org: { companyName: string; bankAccountName: string; bankName: string; bankAccount: string }): string | null {
  if (!org.bankAccount.trim()) return null;
  return `Bank transfer to ${org.bankAccountName.trim() || org.companyName}, ${[org.bankName.trim(), org.bankAccount.trim()].filter(Boolean).join(" ")}`;
}

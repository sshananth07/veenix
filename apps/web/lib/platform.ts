import type { PlatformAlert } from "@veenix/shared";

/** Operator money is US$ millionths from Veenix's price table. */
export const usd = (micros: number) => `US$${(micros / 1_000_000).toFixed(2)}`;

export const SERVICE_NAME: Record<string, string> = {
  mongo: "Database (MongoDB)", valkey: "Cache and queue (Valkey)", storage: "File storage", mail: "Mail", jobs: "Job queue",
  cron: "Daily cron", search: "Search index", openai: "OpenAI", whatsapp: "WhatsApp",
};

/** One meaning per colour across the platform: green fine, amber needs a look, red broken, indigo and grey neutral. */
export const DOT: Record<PlatformAlert["tone"] | "green", string> = {
  green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-red-500", indigo: "bg-[#6474C9]", grey: "bg-slate-400",
};

/** Text tint for a spend percentage: amber from 80%, red from 100%. */
export const pctTone = (pct: number) => (pct >= 100 ? "text-red-700" : pct >= 80 ? "text-amber-800" : "text-muted-foreground");

/** "December 2026" from "2026-12". */
export function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

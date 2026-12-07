import type { PlatformAlert, PlatformFirmDto, TicketPriority, TicketStatus } from "@veenix/shared";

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

/** The five steps a new firm goes through, in order. */
export const SETUP_STEPS: [keyof PlatformFirmDto["setup"], string][] = [
  ["companyDetails", "Company details"], ["sstRate", "SST rate"], ["vendor", "First vendor"], ["lead", "First lead"], ["quotationSent", "First quotation sent"],
];

/** How a firm's state looks wherever it appears: a pill with a dot. */
export const FIRM_STATE: Record<PlatformFirmDto["state"], { label: string; dot: string; pill: string }> = {
  active: { label: "Active", dot: DOT.green, pill: "bg-emerald-50 text-emerald-700" },
  invited: { label: "Invited", dot: DOT.indigo, pill: "bg-indigo-50 text-indigo-800" },
  suspended: { label: "Suspended", dot: DOT.amber, pill: "bg-amber-50 text-amber-800" },
  deleting: { label: "Deleting", dot: DOT.red, pill: "bg-red-50 text-red-700" },
};

/** Text tint for a spend percentage: amber from 80%, red from 100%. */
export const pctTone = (pct: number) => (pct >= 100 ? "text-red-700" : pct >= 80 ? "text-amber-800" : "text-muted-foreground");

/** "December 2026" from "2026-12". */
export function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** Ticket status from the operator's side: open means the operator owes a reply. Members see their own wording. */
export const PLATFORM_TICKET: Record<TicketStatus, { label: string; variant: "warning" | "secondary" | "success" }> = {
  open: { label: "Needs reply", variant: "warning" },
  waiting: { label: "Waiting on firm", variant: "secondary" },
  resolved: { label: "Resolved", variant: "success" },
};

export const PRIORITY_LABEL: Record<TicketPriority, string> = { low: "Low", normal: "Normal", high: "High", urgent: "Urgent" };

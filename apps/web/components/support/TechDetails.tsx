import { ChevronDown, Info } from "lucide-react";
import type { TicketDto } from "@veenix/shared";

/** What was sent along with the report, so nobody wonders what the Veenix team can see. Closed by default. */
export function TechDetails({ context }: { context: TicketDto["context"] }) {
  const rows: [string, string][] = [
    ["Page", context.page],
    ["Browser", [context.browser, context.os].filter(Boolean).join(" on ")],
    ["Veenix version", context.appVersion],
    ["Recent errors", context.failedJobs.length ? `${context.failedJobs.length} background ${context.failedJobs.length === 1 ? "task" : "tasks"} failed in the last 24 hours` : "None"],
  ];
  const shown = rows.filter(([, v]) => v);
  if (!context.page && !context.browser) return null;
  return (
    <details className="group mt-3">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 [&::-webkit-details-marker]:hidden">
        <Info aria-hidden className="size-3.5" />
        Technical details attached
        <ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <dl className="mt-2.5 grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-1.5 text-xs">
        {shown.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className={k === "Page" ? "font-mono [overflow-wrap:anywhere]" : "[overflow-wrap:anywhere]"}>{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

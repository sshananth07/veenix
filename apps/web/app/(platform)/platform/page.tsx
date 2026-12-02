import Link from "next/link";
import { ChevronRight, CircleCheck, RefreshCw } from "lucide-react";
import {
  formatRelative, platformAlerts, setupDone,
  type FailedJobDto, type PlatformFirmDto, type PlatformTicketSummaryDto, type PlatformUsageDto, type ServiceHealthDto,
} from "@veenix/shared";
import { PageHeader } from "@/components/platform/PageHeader";
import { SpendChart } from "@/components/platform/SpendChart";
import { SpendMeter } from "@/components/platform/SpendMeter";
import { Button } from "@/components/ui/button";
import { platformApi } from "@/lib/api";
import { DOT, monthLabel, pctTone, SERVICE_NAME, usd } from "@/lib/platform";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const card = "min-w-0 rounded-xl border bg-card";
const STATES: { key: PlatformFirmDto["state"]; label: string; dot: string }[] = [
  { key: "active", label: "Active", dot: DOT.green }, { key: "invited", label: "Invited", dot: DOT.indigo },
  { key: "suspended", label: "Suspended", dot: DOT.amber }, { key: "deleting", label: "Deleting", dot: DOT.red },
];

function Tile({ href, dot, label, value, children }: { href: string; dot: string; label: string; value: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link href={href} className={cn(card, "flex flex-col gap-2 px-[18px] py-4 outline-none transition-colors hover:border-ring/40 focus-visible:ring-2 focus-visible:ring-ring")}>
      <span className="flex items-center gap-2 text-[13px] text-muted-foreground"><span aria-hidden className={cn("h-2 w-2 rounded-full", dot)} />{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      {children}
    </Link>
  );
}

const Sub = ({ className, children }: { className?: string; children: React.ReactNode }) => <span className={cn("text-xs text-muted-foreground", className)}>{children}</span>;

export default async function OverviewPage() {
  const [firms, usage, tickets, jobs, services] = await Promise.all([
    platformApi<PlatformFirmDto[]>("/firms"),
    platformApi<PlatformUsageDto>("/usage"),
    platformApi<PlatformTicketSummaryDto[]>("/tickets"),
    platformApi<FailedJobDto[]>("/jobs"),
    platformApi<ServiceHealthDto[]>("/health"),
  ]);
  const now = new Date();
  const down = services.filter((s) => !s.up);
  const requiredDown = down.some((s) => s.required);
  const open = tickets.filter((t) => t.status === "open");
  const stale = open.filter((t) => now.getTime() - new Date(t.lastMessageAt).getTime() > DAY);
  const latestJob = jobs[0];
  const budget = usage.budgetMicros;
  const projectedPct = budget ? Math.floor((usage.projectedMicros / budget) * 100) : null;
  const alerts = platformAlerts({ tickets, jobs, usage, firms, now });
  const live = firms.filter((f) => f.state !== "deleting");
  const count = (state: PlatformFirmDto["state"]) => firms.filter((f) => f.state === state).length;

  return (
    <section className="grid gap-5">
      <PageHeader title="Overview" meta={`${monthLabel(usage.month)}, Malaysia time`}>
        <Button asChild size="sm" variant="outline">
          <Link href="/platform" prefetch={false}><RefreshCw aria-hidden />Refresh</Link>
        </Button>
      </PageHeader>

      <div className="grid grid-cols-4 gap-4">
        <Tile href="/platform/health" dot={requiredDown ? DOT.red : down.length ? DOT.amber : DOT.green} label="Services" value={down.length ? `${down.length} down` : "All up"}>
          {down.length
            ? <Sub className={cn("font-medium", requiredDown ? "text-red-700" : "text-amber-800")}>{down.map((s) => SERVICE_NAME[s.service] ?? s.service).join(", ")}</Sub>
            : <Sub>{services.length} of {services.length} services · {services.filter((s) => s.required).length} required</Sub>}
        </Tile>
        <Tile href="/platform/tickets" dot={open.length ? DOT.amber : DOT.green} label="Open tickets" value={open.length}>
          {stale.length ? <Sub className="font-medium text-amber-800">{stale.length} waiting on you for over a day</Sub>
            : open.length ? <Sub>Latest {formatRelative(open[0].lastMessageAt, now).toLowerCase()}</Sub>
            : <Sub>Nothing waiting on you</Sub>}
        </Tile>
        <Tile href="/platform/jobs" dot={jobs.length ? DOT.red : DOT.green} label="Failed jobs" value={jobs.length}>
          {latestJob ? <Sub className="font-medium text-red-700">{latestJob.type} · {formatRelative(latestJob.failedAt, now).toLowerCase()}</Sub> : <Sub>Every job finished</Sub>}
        </Tile>
        <Tile
          href="/platform/usage"
          dot={projectedPct === null || projectedPct < 80 ? DOT.green : projectedPct >= 100 ? DOT.red : DOT.amber}
          label="AI spend this month"
          value={<>{usd(usage.total.micros)}{budget && <span className="ml-1 text-sm font-medium text-muted-foreground">of {usd(budget)}</span>}</>}
        >
          {budget && projectedPct !== null ? (
            <>
              <SpendMeter spent={usage.total.micros} projected={usage.projectedMicros} whole={budget} />
              <Sub className={cn(projectedPct >= 80 && "font-medium", pctTone(projectedPct))}>Heading for {usd(usage.projectedMicros)} ({projectedPct}%) by month-end</Sub>
            </>
          ) : <Sub>No budget set · set one on AI usage</Sub>}
        </Tile>
      </div>

      <div className="grid grid-cols-[minmax(0,2fr)_minmax(300px,1fr)] gap-4">
        <section aria-labelledby="spend-h" className={cn(card, "flex flex-col gap-3.5 px-5 py-[18px]")}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="spend-h" className="text-[15px] font-semibold">AI spend, {monthLabel(usage.month).split(" ")[0]} so far</h2>
            <span className="text-xs text-muted-foreground">Running total across all firms, estimated from Veenix&apos;s price table</span>
          </div>
          <SpendChart usage={usage} />
        </section>

        <section aria-labelledby="att-h" className={cn(card, "flex flex-col")}>
          <div className="flex items-baseline gap-2 px-[18px] pb-2.5 pt-4">
            <h2 id="att-h" className="text-[15px] font-semibold">Needs attention</h2>
            {alerts.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">{alerts.length}</span>}
          </div>
          {alerts.length ? (
            <ul className="flex flex-col px-2 pb-2">
              {alerts.map((a, i) => (
                <li key={i}>
                  <Link href={a.href} className="flex items-start gap-3 rounded-lg p-2.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
                    <span aria-hidden className={cn("mt-[5px] h-2 w-2 shrink-0 rounded-full", DOT[a.tone])} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[13px] font-medium">{a.title}</span>
                      <span className="text-xs text-muted-foreground">{a.meta}</span>
                    </span>
                    <ChevronRight aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-8 pt-4 text-center text-[13px] text-muted-foreground">
              <CircleCheck aria-hidden className="h-5 w-5 text-emerald-600" />
              Nothing needs you right now.
            </p>
          )}
        </section>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <section aria-labelledby="firms-h" className={cn(card, "flex flex-col gap-3.5 px-5 py-[18px]")}>
          <div className="flex items-baseline gap-2">
            <h2 id="firms-h" className="text-[15px] font-semibold">Firms</h2>
            <span className="text-xs tabular-nums text-muted-foreground">{firms.length}</span>
            <Link href="/platform/firms" className="ml-auto text-[13px] font-medium text-primary hover:underline">View all</Link>
          </div>
          {firms.length > 0 && (
            <div aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              {STATES.map((s) => count(s.key) > 0 && <span key={s.key} className={s.dot} style={{ width: `${(count(s.key) / firms.length) * 100}%` }} />)}
            </div>
          )}
          <dl className="grid grid-cols-4 gap-2 text-xs text-muted-foreground">
            {STATES.map((s) => (
              <div key={s.key} className="flex flex-col-reverse gap-0.5">
                <dt className="flex items-center gap-1.5"><span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />{s.label}</dt>
                <dd className="text-lg font-semibold tabular-nums text-foreground">{count(s.key)}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center gap-2.5 border-t pt-3 text-[13px]">
            <span className="text-muted-foreground">Fully set up</span>
            <span className="font-semibold tabular-nums">{live.filter((f) => setupDone(f.setup) === 5).length} of {live.length}</span>
            <span className="ml-auto text-muted-foreground">Stuck at 0 of 5</span>
            <span className="font-semibold tabular-nums">{live.filter((f) => setupDone(f.setup) === 0).length}</span>
          </div>
        </section>

        <section aria-labelledby="svc-h" className={cn(card, "flex flex-col gap-3.5 px-5 py-[18px]")}>
          <div className="flex items-baseline gap-2">
            <h2 id="svc-h" className="text-[15px] font-semibold">Services</h2>
            <span className={cn("text-xs font-medium", requiredDown ? "text-red-700" : down.length ? "text-amber-800" : "text-emerald-700")}>
              {down.length ? `${down.length} down` : "All systems operational"}
            </span>
            <Link href="/platform/health" className="ml-auto text-[13px] font-medium text-primary hover:underline">Health</Link>
          </div>
          <ul className="grid grid-cols-3 gap-2">
            {services.map((s) => (
              <li key={s.service} className="flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-[13px]">
                <span className={cn("h-2 w-2 shrink-0 rounded-full", s.up ? DOT.green : s.required ? DOT.red : DOT.amber)}>
                  <span className="sr-only">{s.up ? "up" : "down"}</span>
                </span>
                <span className="truncate" title={s.detail}>{(SERVICE_NAME[s.service] ?? s.service).replace(/ \(.*\)$/, "")}</span>
                {s.required && <span title="Required: decides what public /v1/health answers" className="ml-auto rounded bg-muted px-1.5 py-px text-[10px] font-semibold text-muted-foreground">REQ</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  );
}

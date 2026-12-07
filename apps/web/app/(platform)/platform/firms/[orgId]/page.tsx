import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { dailySeries, formatNumber, setupDone, type FailedJobDto, type PlatformFirmDto, type PlatformTicketSummaryDto, type PlatformUsageDto } from "@veenix/shared";
import { retryJob } from "@/actions/platform";
import { ActionButton } from "@/components/ActionButton";
import { AllowanceDialog } from "@/components/platform/AllowanceDialog";
import { FirmDangerZone, FirmHeaderActions } from "@/components/platform/firm-actions";
import { PageHeader } from "@/components/platform/PageHeader";
import { RelativeTime } from "@/components/platform/RelativeTime";
import { Sparkline } from "@/components/platform/Sparkline";
import { SpendMeter } from "@/components/platform/SpendMeter";
import { StatePill } from "@/components/platform/StatePill";
import { Badge } from "@/components/ui/badge";
import { platformApi } from "@/lib/api";
import { PLATFORM_TICKET, SETUP_STEPS, pctTone, usd } from "@/lib/platform";
import { cn, formatDate, initials } from "@/lib/utils";

export const dynamic = "force-dynamic";

const MAX_TICKETS = 8;
const MAX_JOBS = 10;

function Panel({ title, count, action, children }: { title: string; count?: number; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card shadow-xs">
      <header className="flex items-center gap-2 border-b px-5 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {count !== undefined && <span className="text-xs font-medium tabular-nums text-muted-foreground">{count}</span>}
        {action && <div className="ml-auto">{action}</div>}
      </header>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-5 py-6 text-[13px] text-muted-foreground">{children}</p>;

function Sub({ firm }: { firm: PlatformFirmDto }) {
  const lead = firm.deleteAt ? <span className="font-medium text-red-700">Deletes on {formatDate(firm.deleteAt)}</span>
    : firm.state === "invited" && firm.ownerInvite ? `Invite sent to ${firm.ownerInvite}` : `Since ${formatDate(firm.createdAt)}`;
  return (
    <>
      {lead} · {firm.members} {firm.members === 1 ? "member" : "members"} · {firm.lastActivityAt ? <>last active <RelativeTime value={firm.lastActivityAt} /></> : "no activity yet"}
    </>
  );
}

export default async function FirmPage(props: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await props.params;
  const [firms, usage, tickets, jobs] = await Promise.all([
    platformApi<PlatformFirmDto[]>("/firms"), platformApi<PlatformUsageDto>("/usage"),
    platformApi<PlatformTicketSummaryDto[]>("/tickets"), platformApi<FailedJobDto[]>("/jobs"),
  ]);
  const firm = firms.find((f) => f.id === orgId);
  if (!firm) notFound();
  const use = usage.firms.find((u) => u.orgId === orgId);
  const mine = tickets.filter((t) => t.orgId === orgId);
  const failed = jobs.filter((j) => j.orgId === orgId);
  const series = dailySeries(use?.byDay ?? [], usage.month);
  const done = setupDone(firm.setup);

  return (
    <section className="grid gap-4">
      <PageHeader
        title={firm.companyName}
        crumbs={[{ label: "Firms", href: "/platform/firms" }]}
        lead={<span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-sm font-semibold text-primary">{initials(firm.companyName)}</span>}
        badge={<StatePill state={firm.state} />}
        subtitle={<Sub firm={firm} />}
      >
        <FirmHeaderActions firm={firm} />
      </PageHeader>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid gap-4">
          <Panel title="AI use this month" action={use && <AllowanceDialog orgId={firm.id} companyName={firm.companyName} allowanceMicros={use.allowanceMicros} label="Change allowance" />}>
            {use && (
              <div className="grid gap-5 px-5 py-4">
                <div className="grid gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-semibold tabular-nums">{usd(use.micros)}</span>
                    <span className="text-[13px] text-muted-foreground">of {usd(use.allowanceMicros)} allowance</span>
                    <span className={cn("ml-auto text-[13px] font-semibold tabular-nums", pctTone(use.allowancePct))}>{use.allowancePct}%</span>
                  </div>
                  <SpendMeter spent={use.micros} whole={use.allowanceMicros} className={cn(use.allowancePct >= 100 && "[&>span:last-child]:bg-red-600", use.allowancePct >= 80 && use.allowancePct < 100 && "[&>span:last-child]:bg-amber-500")} />
                  {use.allowancePct >= 100 && <p className="text-xs text-red-700">VeenBot has stopped for this firm until next month.</p>}
                </div>
                {use.micros === 0 ? (
                  <p className="text-[13px] text-muted-foreground">No AI use this month.</p>
                ) : (
                  <>
                    <div className="grid gap-1">
                      <span className="text-xs text-muted-foreground">Daily spend, day 1 to {series.length}</span>
                      <Sparkline values={series} label={`Daily AI spend this month for ${firm.companyName}`} width={520} height={56} fluid />
                    </div>
                    <ul className="divide-y text-[13px]">
                      {use.byModel.map((m) => (
                        <li key={m.model} className="flex items-baseline gap-3 py-2 first:pt-0 last:pb-0">
                          <span className="font-mono text-xs">{m.model}</span>
                          <span className="ml-auto text-xs text-muted-foreground tabular-nums">{formatNumber(m.input, 0)} in, {formatNumber(m.output, 0)} out</span>
                          <span className="w-20 text-right tabular-nums">{usd(m.micros)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </Panel>

          <Panel title="Tickets" count={mine.length}>
            {mine.length === 0 ? <Empty>This firm hasn&apos;t reported a problem.</Empty> : (
              <ul className="divide-y">
                {mine.slice(0, MAX_TICKETS).map((t) => (
                  <li key={t.id} className="flex items-center gap-3 px-5 py-2.5 text-[13px]">
                    <Link href={`/platform/tickets/${t.orgId}/${t.id}`} className="rounded-sm font-medium tabular-nums text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">{t.number}</Link>
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    <Badge variant={PLATFORM_TICKET[t.status].variant}>{PLATFORM_TICKET[t.status].label}</Badge>
                    <RelativeTime value={t.lastMessageAt} className="w-24 text-right text-xs text-muted-foreground" />
                  </li>
                ))}
                {mine.length > MAX_TICKETS && <li className="px-5 py-2.5 text-xs text-muted-foreground">{mine.length - MAX_TICKETS} more in <Link href="/platform/tickets" className="text-primary hover:underline">Tickets</Link></li>}
              </ul>
            )}
          </Panel>

          <Panel title="Failed jobs" count={failed.length}>
            {failed.length === 0 ? <Empty>No failed jobs.</Empty> : (
              <ul className="divide-y">
                {failed.slice(0, MAX_JOBS).map((j) => (
                  <li key={j.id} className="flex items-start gap-4 px-5 py-3">
                    <div className="grid min-w-0 flex-1 gap-1">
                      <div className="flex items-baseline gap-2 text-[13px]">
                        <span className="font-mono text-xs font-medium">{j.type}</span>
                        <span className="text-xs text-muted-foreground">{j.attempts} {j.attempts === 1 ? "attempt" : "attempts"} · failed <RelativeTime value={j.failedAt} /></span>
                      </div>
                      <p className="line-clamp-2 break-words font-mono text-xs text-muted-foreground">{j.lastError ?? "No error recorded"}</p>
                    </div>
                    <div className="grid shrink-0 justify-items-end gap-2">
                      <ActionButton size="sm" variant="outline" action={retryJob.bind(null, j.orgId, j.id)} pendingLabel="Retrying...">Retry</ActionButton>
                    </div>
                  </li>
                ))}
                {failed.length > MAX_JOBS && <li className="px-5 py-2.5 text-xs text-muted-foreground">{failed.length - MAX_JOBS} more in <Link href="/platform/jobs" className="text-primary hover:underline">Failed jobs</Link></li>}
              </ul>
            )}
          </Panel>
        </div>

        <aside className="grid gap-4">
          <Panel title="Setup" action={<span className="text-xs font-medium tabular-nums text-muted-foreground">{done} of {SETUP_STEPS.length}</span>}>
            <ol className="grid gap-0.5 px-5 py-3">
              {SETUP_STEPS.map(([key, label]) => (
                <li key={key} className="flex items-center gap-2.5 py-1.5 text-[13px]">
                  <span aria-hidden className={cn("flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border", firm.setup[key] ? "border-emerald-600 bg-emerald-600 text-white" : "border-border")}>
                    {firm.setup[key] && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                  <span className={firm.setup[key] ? undefined : "text-muted-foreground"}>{label}</span>
                  <span className="sr-only">{firm.setup[key] ? "done" : "not done yet"}</span>
                </li>
              ))}
            </ol>
          </Panel>
          <FirmDangerZone firm={firm} />
        </aside>
      </div>
    </section>
  );
}

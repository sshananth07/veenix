import { dailySeries, formatNumber, type PlatformUsageDto } from "@veenix/shared";
import { setOpenAiBudget } from "@/actions/platform";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AllowanceDialog } from "@/components/platform/AllowanceDialog";
import { PageHeader } from "@/components/platform/PageHeader";
import { Sparkline } from "@/components/platform/Sparkline";
import { SpendChartCard } from "@/components/platform/SpendChart";
import { SpendMeter } from "@/components/platform/SpendMeter";
import { platformApi } from "@/lib/api";
import { monthLabel, pctTone, usd } from "@/lib/platform";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const usdInput = (micros: number | null) => (micros == null ? "" : (micros / 1_000_000).toFixed(2));
const tokens = (n: number) => formatNumber(n, 0);

function Stat({ label, value, note, noteClassName, children }: { label: string; value: string; note?: string; noteClassName?: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-xs">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      {children && <div className="mt-2">{children}</div>}
      {note && <div className={cn("mt-1 text-xs text-muted-foreground", noteClassName)}>{note}</div>}
    </div>
  );
}

export default async function PlatformUsagePage() {
  const u = await platformApi<PlatformUsageDto>("/usage");
  const now = new Date();
  const projectedPct = u.budgetMicros ? Math.floor((u.projectedMicros / u.budgetMicros) * 100) : null;
  return (
    <section className="grid gap-4">
      <PageHeader title="AI usage" meta={`${monthLabel(u.month)}, Malaysia time`}>
        <FormDialog
          trigger={<Button size="sm" variant="outline">{u.budgetMicros == null ? "Set OpenAI budget" : "Change OpenAI budget"}</Button>}
          title="Monthly OpenAI budget"
          description="You're emailed once a month when estimated spend reaches 80% of it. Leave blank for no budget."
          submitLabel="Save"
          action={setOpenAiBudget}
        >
          <Field label="Budget (US$ a month)" htmlFor="budget">
            <Input id="budget" name="budget" type="number" min={0} step="0.01" defaultValue={usdInput(u.budgetMicros)} />
          </Field>
        </FormDialog>
      </PageHeader>
      <p className="text-xs text-muted-foreground">All amounts are estimates from Veenix&apos;s own price table, not OpenAI&apos;s bill.</p>

      <div className="grid grid-cols-4 gap-3">
        <Stat label="Spent this month" value={usd(u.total.micros)} note="All firms" />
        <Stat label="Projected month-end" value={usd(u.projectedMicros)} note="At this month's pace so far" />
        <Stat
          label="OpenAI budget"
          value={u.budgetMicros == null ? "Not set" : `${u.budgetPct}% of ${usd(u.budgetMicros)}`}
          note={u.budgetMicros == null ? "Set one to be warned at 80%" : `Heading for ${usd(u.projectedMicros)} (${projectedPct}%) by month-end`}
          noteClassName={projectedPct === null ? undefined : cn(projectedPct >= 80 && "font-medium", pctTone(projectedPct))}
        >
          {u.budgetMicros != null && <SpendMeter spent={u.total.micros} projected={u.projectedMicros} whole={u.budgetMicros} />}
        </Stat>
        <Stat label="Tokens" value={tokens(u.total.input + u.total.output)} note={`${tokens(u.total.input)} in (${tokens(u.total.cached)} cached), ${tokens(u.total.output)} out`} />
      </div>

      <SpendChartCard usage={u} />

      <div className="rounded-xl border bg-card shadow-xs">
        <Table className="min-w-[1120px]">
          <TableHeader>
            <TableRow>
              <TableHead>Firm</TableHead>
              <TableHead className="text-right">Spent</TableHead>
              <TableHead>Allowance use</TableHead>
              <TableHead>Daily spend</TableHead>
              <TableHead className="text-right">Input</TableHead>
              <TableHead className="text-right">Cached</TableHead>
              <TableHead className="text-right">Output</TableHead>
              <TableHead className="text-right">Allowance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {u.firms.map((f) => (
              <TableRow key={f.orgId} className="align-top">
                <TableCell>
                  <details>
                    <summary className="cursor-pointer font-medium">{f.companyName}</summary>
                    {f.byDay.length === 0 ? (
                      <p className="mt-2 text-xs text-muted-foreground">No AI use this month.</p>
                    ) : (
                      <div className="mt-2 grid grid-cols-2 gap-6 text-xs">
                        <div>
                          <div className="mb-1 font-medium text-muted-foreground">By day</div>
                          <ul className="space-y-0.5 tabular-nums">
                            {f.byDay.map((d) => <li key={d.day} className="flex justify-between gap-4"><span>{d.day}</span><span>{usd(d.micros)}</span></li>)}
                          </ul>
                        </div>
                        <div>
                          <div className="mb-1 font-medium text-muted-foreground">By model</div>
                          <ul className="space-y-0.5 tabular-nums">
                            {f.byModel.map((m) => (
                              <li key={m.model} className="flex justify-between gap-4">
                                <span className="font-mono">{m.model}</span>
                                <span>{usd(m.micros)} · {tokens(m.input)} in, {tokens(m.output)} out</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}
                  </details>
                </TableCell>
                <TableCell className="text-right tabular-nums">{usd(f.micros)}</TableCell>
                <TableCell>
                  <div className="flex h-5 items-center gap-2.5">
                    <SpendMeter spent={f.micros} whole={f.allowanceMicros} allowance className="w-24" />
                    <span className={cn("w-10 text-right text-[13px] tabular-nums", f.allowancePct >= 80 ? "font-semibold" : "text-muted-foreground", f.allowancePct >= 80 && pctTone(f.allowancePct))}>{f.allowancePct}%</span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex h-5 items-center">
                    <Sparkline values={dailySeries(f.byDay, u.month, now)} label={`Daily AI spend this month for ${f.companyName}`} height={20} />
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{tokens(f.input)}</TableCell>
                <TableCell className="text-right tabular-nums">{tokens(f.cached)}</TableCell>
                <TableCell className="text-right tabular-nums">{tokens(f.output)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <span className="tabular-nums">{usd(f.allowanceMicros)}</span>
                    <AllowanceDialog orgId={f.orgId} companyName={f.companyName} allowanceMicros={f.allowanceMicros} />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

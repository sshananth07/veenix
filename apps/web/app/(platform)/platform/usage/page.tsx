import { Gauge } from "lucide-react";
import { formatNumber, type PlatformUsageDto } from "@veenix/shared";
import { setFirmAllowance, setOpenAiBudget } from "@/actions/platform";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { platformApi } from "@/lib/api";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const usd = (micros: number) => `US$${(micros / 1_000_000).toFixed(2)}`;
const usdInput = (micros: number | null) => (micros == null ? "" : (micros / 1_000_000).toFixed(2));
const tokens = (n: number) => formatNumber(n, 0);

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-xs">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-xs text-muted-foreground">{note}</div>}
    </div>
  );
}

export default async function PlatformUsagePage() {
  const u = await platformApi<PlatformUsageDto>("/usage");
  return (
    <section className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Gauge className="h-5 w-5 text-primary" />
          <h1 className="text-2xl font-semibold tracking-tight">AI usage</h1>
          <span className="text-sm text-muted-foreground">{u.month}, Malaysia time</span>
        </div>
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
      </div>
      <p className="text-xs text-muted-foreground">All amounts are estimates from Veenix&apos;s own price table, not OpenAI&apos;s bill.</p>

      <div className="grid grid-cols-4 gap-3">
        <Stat label="Spent this month" value={usd(u.total.micros)} note="All firms" />
        <Stat label="Projected month-end" value={usd(u.projectedMicros)} note="At this month's pace so far" />
        <Stat
          label="OpenAI budget"
          value={u.budgetMicros == null ? "Not set" : `${u.budgetPct}% of ${usd(u.budgetMicros)}`}
          note={u.budgetMicros == null ? "Set one to be warned at 80%" : undefined}
        />
        <Stat label="Tokens" value={tokens(u.total.input + u.total.output)} note={`${tokens(u.total.input)} in (${tokens(u.total.cached)} cached), ${tokens(u.total.output)} out`} />
      </div>

      <div className="rounded-xl border bg-card shadow-xs">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Firm</TableHead>
              <TableHead className="text-right">Spent</TableHead>
              <TableHead className="text-right">Of allowance</TableHead>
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
                <TableCell className={cn("text-right tabular-nums", f.allowancePct >= 100 ? "font-semibold text-destructive" : f.allowancePct >= 80 && "font-semibold text-amber-600")}>
                  {f.allowancePct}%
                </TableCell>
                <TableCell className="text-right tabular-nums">{tokens(f.input)}</TableCell>
                <TableCell className="text-right tabular-nums">{tokens(f.cached)}</TableCell>
                <TableCell className="text-right tabular-nums">{tokens(f.output)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <span className="tabular-nums">{usd(f.allowanceMicros)}</span>
                    <FormDialog
                      trigger={<Button size="sm" variant="outline">Change</Button>}
                      title={`${f.companyName}'s monthly allowance`}
                      description="VeenBot stops for this firm when its month's estimated spend reaches this. A change applies to its next request."
                      submitLabel="Save"
                      action={setFirmAllowance.bind(null, f.orgId)}
                    >
                      <Field label="Allowance (US$ a month)" htmlFor={`allowance-${f.orgId}`} required>
                        <Input id={`allowance-${f.orgId}`} name="allowance" type="number" min={0} step="0.01" required defaultValue={usdInput(f.allowanceMicros)} />
                      </Field>
                    </FormDialog>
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

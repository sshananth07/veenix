import { cumulativeSpend, formatDate, type PlatformUsageDto } from "@veenix/shared";
import { monthLabel, usd } from "@/lib/platform";

const axis = (micros: number) => `$${(micros / 1_000_000).toFixed(micros >= 10_000_000 ? 0 : 2)}`;
const short = (day: string) => formatDate(`${day}T12:00:00+08:00`).replace(/ \d{4}$/, "");

function Key({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return <span className="flex items-center gap-1.5">{swatch}{label}</span>;
}

/** The month's running AI spend across firms: solid to today, lighter where the month is heading, with the budget lines. */
export function SpendChart({ usage }: { usage: PlatformUsageDto }) {
  const days = cumulativeSpend(usage);
  const today = days.filter((d) => !d.projected).at(-1);
  const end = days.at(-1)!;
  const budget = usage.budgetMicros;
  const top = Math.max(budget ?? 0, end.micros, 1);
  const y = (v: number) => `${(v / top) * 100}%`;
  const ticks = [1, 8, 15, 22, days.length].filter((d) => !today || Math.abs(d - days.indexOf(today) - 1) > 2 || d === days.length);

  const summary = `Running AI spend: ${usd(today?.micros ?? 0)} by ${short(today?.day ?? days[0].day)}`
    + (end.projected ? `, projected ${usd(end.micros)} by ${short(end.day)}` : "")
    + (budget ? ` against a ${usd(budget)} budget` : ", no budget set");

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Key swatch={<span className="h-2.5 w-2.5 rounded-sm bg-primary" />} label="Spent" />
        <Key swatch={<span className="h-2.5 w-2.5 rounded-sm bg-[#C9CEEC]" />} label="Projected" />
        {budget && <Key swatch={<span className="w-3.5 border-t-2 border-dashed border-red-700" />} label="Budget" />}
        {budget && <Key swatch={<span className="w-3.5 border-t border-dashed border-amber-500" />} label="80% alert" />}
      </div>
      <div className="flex min-h-[200px] flex-1 gap-2.5">
        <div aria-hidden className="mb-[22px] flex w-10 flex-col justify-between text-right text-[11px] tabular-nums text-muted-foreground">
          <span className="-mt-1.5">{axis(top)}</span><span>{axis(top / 2)}</span><span className="-mb-1.5">$0</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div role="img" aria-label={summary} className="relative flex-1 border-b">
            <span aria-hidden className="absolute inset-x-0 bottom-1/2 border-t border-border/60" />
            <span aria-hidden className="absolute inset-x-0 top-0 border-t border-border/60" />
            {budget && <span aria-hidden className="absolute inset-x-0 border-t-2 border-dashed border-red-700" style={{ bottom: y(budget) }} />}
            {budget && <span aria-hidden className="absolute inset-x-0 border-t border-dashed border-amber-500" style={{ bottom: y(budget * 0.8) }} />}
            <div className="absolute inset-0 flex items-end gap-[3px]">
              {days.map((d) => (
                <span
                  key={d.day}
                  title={`${short(d.day)} · ${usd(d.micros)}${d.projected ? " projected" : ""}`}
                  className={`flex-1 rounded-t-[3px] transition-opacity hover:opacity-75 ${d.projected ? "bg-[#C9CEEC]" : "bg-primary"}`}
                  style={{ height: y(d.micros), minHeight: d.micros ? 2 : 0 }}
                />
              ))}
            </div>
          </div>
          <div aria-hidden className="relative h-4 text-[11px] text-muted-foreground">
            {ticks.map((d) => (
              <span key={d} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((d - 0.5) / days.length) * 100}%` }}>{short(days[d - 1].day)}</span>
            ))}
            {today && today !== end && (
              <span className="absolute -translate-x-1/2 whitespace-nowrap font-medium text-foreground" style={{ left: `${((days.indexOf(today) + 0.5) / days.length) * 100}%` }}>Today</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The chart with its title, the same on Overview and AI usage. */
export function SpendChartCard({ usage }: { usage: PlatformUsageDto }) {
  return (
    <section aria-labelledby="spend-h" className="flex min-w-0 flex-col gap-3.5 rounded-xl border bg-card px-5 py-[18px]">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="spend-h" className="text-[15px] font-semibold">AI spend, {monthLabel(usage.month).split(" ")[0]} so far</h2>
        <span className="text-xs text-muted-foreground">Running total across all firms, estimated from Veenix&apos;s price table</span>
      </div>
      <SpendChart usage={usage} />
    </section>
  );
}

import { addDays, mytStartOfDay, type TaskDto } from "@veenix/shared";
import { cn } from "@/lib/utils";
import { stageOf } from "./TaskBoard";

const WEEKS = 8;
// Categorical pair checked with the dataviz validator (light surface): CVD ΔE 23, normal-vision ΔE 24.
// Aqua sits under 3:1 contrast, so the chart carries a legend and a table view.
const OPENED = "#2a78d6";
const CLOSED = "#1baf7a";

const shortDate = (d: Date) => new Intl.DateTimeFormat("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short" }).format(d);

/** Monday 00:00 Malaysian time of the week containing `d`. */
function weekStart(d: Date) {
  const day = mytStartOfDay(d);
  const dow = new Date(day.getTime() + 8 * 3_600_000).getUTCDay(); // 0 = Sunday
  return addDays(day, -((dow + 6) % 7));
}

/** The workload at a glance, and whether work is being closed as fast as it arrives. */
export function TaskOverview({ tasks, team }: { tasks: TaskDto[]; team: boolean }) {
  const now = new Date();
  const open = tasks.filter((t) => t.status === "open");
  const overdue = open.filter((t) => t.dueAt && new Date(t.dueAt) < now);
  const inProgress = open.filter((t) => stageOf(t) === "in_progress" && !overdue.includes(t));
  const todo = open.length - overdue.length - inProgress.length;
  const weekEnd = addDays(weekStart(now), 7);
  const dueThisWeek = open.filter((t) => t.dueAt && new Date(t.dueAt) >= now && new Date(t.dueAt) < weekEnd).length;
  const undated = open.filter((t) => !t.dueAt).length;
  const unassigned = open.filter((t) => !t.assigneeId).length;

  const segments = [
    { label: "Overdue", n: overdue.length, bar: "bg-red-500" },
    { label: "In progress", n: inProgress.length, bar: "bg-primary" },
    { label: "To do", n: todo, bar: "bg-slate-300" },
  ];

  const projects = new Map<string, { name: string; n: number; overdue: number }>();
  for (const t of open) {
    const key = t.projectId ?? "none";
    const p = projects.get(key) ?? { name: t.projectName ?? (t.projectId ? "Project" : "No project"), n: 0, overdue: 0 };
    p.n++;
    if (overdue.includes(t)) p.overdue++;
    projects.set(key, p);
  }
  const topProjects = [...projects.values()].sort((a, b) => b.n - a.n).slice(0, 5);
  const maxProject = Math.max(1, ...topProjects.map((p) => p.n));

  const first = addDays(weekStart(now), -7 * (WEEKS - 1));
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const from = addDays(first, 7 * i), to = addDays(from, 7);
    const within = (d: Date | string | null) => !!d && new Date(d) >= from && new Date(d) < to;
    return { from, opened: tasks.filter((t) => within(t.createdAt)).length, closed: tasks.filter((t) => within(t.doneAt)).length };
  });
  const opened = weeks.reduce((s, w) => s + w.opened, 0);
  const closed = weeks.reduce((s, w) => s + w.closed, 0);
  const peak = Math.max(1, ...weeks.flatMap((w) => [w.opened, w.closed]));
  const net = opened - closed;
  const trend =
    opened + closed === 0
      ? "No tasks opened or closed in the last 8 weeks."
      : net > 0
        ? `${net} more opened than closed: open work is growing.`
        : net < 0
          ? `${-net} more closed than opened: open work is shrinking.`
          : "Closed as many as were opened: open work is holding steady.";

  return (
    <div className="grid gap-4 @5xl:grid-cols-[1fr_1.25fr]">
      <section aria-labelledby="workload" className="rounded-xl border bg-card p-5 shadow-xs">
        <h2 id="workload" className="font-semibold tracking-tight">
          {team ? "Team workload" : "Your workload"}
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">{open.length}</span> open
          {overdue.length > 0 && (
            <>
              , <span className="font-semibold text-red-700 tabular-nums">{overdue.length}</span> overdue
            </>
          )}
        </p>

        {open.length > 0 && (
          <>
            <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={segments.map((s) => `${s.n} ${s.label.toLowerCase()}`).join(", ")}>
              {segments.filter((s) => s.n > 0).map((s) => (
                <span key={s.label} className={cn("h-full first:rounded-l-full last:rounded-r-full", s.bar)} style={{ width: `${(s.n / open.length) * 100}%` }} />
              ))}
            </div>
            <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {segments.map((s) => (
                <li key={s.label} className="flex items-center gap-1.5">
                  <span className={cn("size-2 rounded-full", s.bar)} aria-hidden />
                  {s.label} <span className="font-semibold text-foreground tabular-nums">{s.n}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <dl className="mt-4 grid grid-cols-3 divide-x rounded-lg border text-center">
          {[
            ["Due this week", dueThisWeek],
            ["No due date", undated],
            ["Unassigned", unassigned],
          ].map(([label, n]) => (
            <div key={label} className="px-2 py-2.5">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>

        {topProjects.length > 0 && (
          <>
            <h3 className="mt-5 mb-2 text-xs font-medium text-muted-foreground">Open tasks by project</h3>
            <ul className="grid gap-2">
              {topProjects.map((p) => (
                <li key={p.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
                  <span className="truncate">{p.name}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    <span className="font-semibold text-foreground">{p.n}</span>
                    {p.overdue > 0 && <span className="text-red-700"> · {p.overdue} overdue</span>}
                  </span>
                  <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-primary/70" style={{ width: `${(p.n / maxProject) * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="flow" className="flex flex-col rounded-xl border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div>
            <h2 id="flow" className="font-semibold tracking-tight">
              Opened vs closed
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Last 8 weeks. {trend}</p>
          </div>
          <ul className="flex gap-3 text-xs text-muted-foreground">
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: OPENED }} aria-hidden />
              Opened <span className="font-semibold text-foreground tabular-nums">{opened}</span>
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: CLOSED }} aria-hidden />
              Closed <span className="font-semibold text-foreground tabular-nums">{closed}</span>
            </li>
          </ul>
        </div>

        <div className="mt-5 flex min-h-44 flex-1 flex-col">
          <div className="relative flex flex-1 items-end gap-1 border-b border-border" role="img" aria-label={`Opened and closed tasks per week. ${opened} opened, ${closed} closed.`}>
            <span className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border/70" aria-hidden />
            <span className="pointer-events-none absolute -top-2 right-0 bg-card pl-1 text-[10px] tabular-nums text-muted-foreground" aria-hidden>
              {peak}
            </span>
            {weeks.map((w, i) => (
              <div key={i} className="group relative flex h-full flex-1 items-end justify-center gap-0.5 rounded-t-md hover:bg-muted/60">
                {[
                  [w.opened, OPENED],
                  [w.closed, CLOSED],
                ].map(([n, color], j) => (
                  <span
                    key={j}
                    className="w-2.5 rounded-t-[4px] @3xl:w-3.5"
                    style={{ height: Number(n) ? `${(Number(n) / peak) * 100}%` : 2, background: Number(n) ? String(color) : "hsl(var(--border))" }}
                  />
                ))}
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md group-hover:block">
                  <span className="block font-medium">Week of {shortDate(w.from)}</span>
                  <span className="block tabular-nums text-muted-foreground">
                    {w.opened} opened · {w.closed} closed
                  </span>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex gap-1 text-[10px] text-muted-foreground" aria-hidden>
            {weeks.map((w, i) => (
              <span key={i} className={cn("flex-1 text-center tabular-nums", i % 2 === 1 && "max-@3xl:invisible")}>
                {i === WEEKS - 1 ? "This week" : shortDate(w.from)}
              </span>
            ))}
          </div>
        </div>

        <details className="mt-3 text-xs">
          <summary className="w-fit cursor-pointer rounded text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            Show as a table
          </summary>
          <table className="mt-2 w-full tabular-nums">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Week of</th>
                <th className="py-1 text-right font-medium">Opened</th>
                <th className="py-1 text-right font-medium">Closed</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {weeks.map((w, i) => (
                <tr key={i}>
                  <td className="py-1">{shortDate(w.from)}</td>
                  <td className="py-1 text-right">{w.opened}</td>
                  <td className="py-1 text-right">{w.closed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
    </div>
  );
}


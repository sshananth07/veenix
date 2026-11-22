import Link from "next/link";
import { addDays, mytStartOfDay, type TaskDto } from "@veenix/shared";
import { cn } from "@/lib/utils";
import { stageOf } from "./TaskBoard";

const DAYS = 14;
const MYT = 8 * 3_600_000;
const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-MY", { timeZone: "Asia/Kuala_Lumpur", ...opts });
const weekday = fmt({ weekday: "narrow" }), dayNum = fmt({ day: "numeric" }), month = fmt({ month: "short" }), full = fmt({ weekday: "short", day: "numeric", month: "short" });

type Slot = "overdue" | number | "later";

/** Open tasks over the next two weeks, one row per project: a dot on each due day, overdue and later at the edges. */
export function TaskTimeline({ tasks }: { tasks: TaskDto[] }) {
  const now = new Date();
  const today = mytStartOfDay(now);
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, i));
  const open = tasks.filter((t) => t.status === "open");
  const dated = open.filter((t) => t.dueAt);
  const slotOf = (t: TaskDto): Slot => {
    const due = new Date(t.dueAt!);
    if (due < now) return "overdue";
    const i = Math.floor((due.getTime() - today.getTime()) / 86_400_000);
    return i < DAYS ? i : "later";
  };

  const rows = new Map<string, { id: string | null; name: string; tasks: TaskDto[] }>();
  for (const t of dated) {
    const key = t.projectId ?? "none";
    const row = rows.get(key) ?? { id: t.projectId, name: t.projectName ?? (t.projectId ? "Project" : "No project"), tasks: [] };
    row.tasks.push(t);
    rows.set(key, row);
  }
  const ordered = [...rows.values()].sort((a, b) => (a.id ? 0 : 1) - (b.id ? 0 : 1) || b.tasks.length - a.tasks.length);
  const undated = open.length - dated.length;

  if (ordered.length === 0) {
    return (
      <div className="rounded-xl border border-dashed bg-card px-6 py-12 text-center">
        <p className="font-semibold">Nothing scheduled</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          {open.length > 0 ? "None of the open tasks has a due date yet. Give them one to see them here." : "Open tasks with a due date show up here, day by day."}
        </p>
      </div>
    );
  }

  const cols = `minmax(10rem,16rem) 4rem repeat(${DAYS}, minmax(2.25rem, 1fr)) 4rem`;
  const weekend = (d: Date) => [0, 6].includes(new Date(d.getTime() + MYT).getUTCDay());
  const edge = "bg-muted/50 text-[11px] font-medium text-muted-foreground";

  return (
    <section aria-label="Timeline of open tasks" className="rounded-xl border bg-card shadow-xs">
      <div className="overflow-x-auto @5xl:overflow-visible">
        <div className="min-w-[56rem] @5xl:min-w-0">
          <div className="grid border-b text-center" style={{ gridTemplateColumns: cols }}>
            <span className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Project</span>
            <span className={cn(edge, "flex items-end justify-center pb-2.5 text-red-700")}>Overdue</span>
            {days.map((d, i) => {
              const isToday = i === 0;
              const newMonth = i === 0 || dayNum.format(d) === "1";
              return (
                <span key={i} className={cn("flex flex-col items-center justify-end pt-1.5 pb-2", weekend(d) && "bg-muted/40", isToday && "bg-primary/[0.06]")}>
                  <span className="h-3.5 text-[10px] font-medium text-muted-foreground">{newMonth ? month.format(d) : ""}</span>
                  <span className="text-[10px] text-muted-foreground">{weekday.format(d)}</span>
                  <span className={cn("mt-0.5 flex size-6 items-center justify-center rounded-full text-xs tabular-nums", isToday ? "bg-primary font-semibold text-primary-foreground" : "text-foreground")}>
                    {dayNum.format(d)}
                  </span>
                </span>
              );
            })}
            <span className={cn(edge, "flex items-end justify-center pb-2.5")}>Later</span>
          </div>

          <ul className="divide-y">
            {ordered.map((row) => {
              const slots: Slot[] = ["overdue", ...days.map((_, i) => i), "later"];
              return (
                <li key={row.id ?? "none"} className="grid" style={{ gridTemplateColumns: cols }}>
                  <span className="flex min-w-0 items-center px-4 py-3 text-sm">
                    {row.id ? (
                      <Link href={`/projects/${row.id}?tab=updates`} title={row.name} className="truncate font-medium hover:underline">
                        {row.name}
                      </Link>
                    ) : (
                      <span className="truncate text-muted-foreground">{row.name}</span>
                    )}
                  </span>
                  {slots.map((slot) => {
                    const here = row.tasks.filter((t) => slotOf(t) === slot);
                    const isEdge = typeof slot !== "number";
                    return (
                      <span
                        key={String(slot)}
                        className={cn(
                          "relative flex items-center justify-center",
                          isEdge && "bg-muted/50",
                          typeof slot === "number" && weekend(days[slot]) && "bg-muted/40",
                          slot === 0 && "bg-primary/[0.06]",
                        )}
                      >
                        {here.length > 0 && <Marks tasks={here} slot={slot} day={typeof slot === "number" ? days[slot] : null} />}
                      </span>
                    );
                  })}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full border-2 border-primary" aria-hidden /> To do
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-primary" aria-hidden /> In progress
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-red-500" aria-hidden /> Overdue
        </span>
        {undated > 0 && <span className="ml-auto">{undated} open {undated === 1 ? "task has" : "tasks have"} no due date, so {undated === 1 ? "it isn't" : "they aren't"} shown</span>}
      </div>
    </section>
  );
}

/** The dots for one cell, with the task titles on hover or keyboard focus. */
function Marks({ tasks, slot, day }: { tasks: TaskDto[]; slot: Slot; day: Date | null }) {
  const when = slot === "overdue" ? "Overdue" : slot === "later" ? "Due after the next two weeks" : `Due ${full.format(day!)}`;
  const label = `${when}: ${tasks.map((t) => t.title).join(", ")}`;
  const shown = tasks.slice(0, 3);
  return (
    <span tabIndex={0} aria-label={label} className="group/mark flex items-center -space-x-1 rounded-full p-1.5 outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
      {shown.map((t) => (
        <span
          key={t.id}
          className={cn(
            "size-3 rounded-full ring-2 ring-card",
            slot === "overdue" ? "bg-red-500" : stageOf(t) === "in_progress" ? "bg-primary" : "border-2 border-primary bg-card",
          )}
        />
      ))}
      {tasks.length > shown.length && <span className="ml-1.5 text-[10px] font-semibold tabular-nums text-muted-foreground">+{tasks.length - shown.length}</span>}
      <span className="pointer-events-none absolute top-full left-1/2 z-20 mt-1 hidden w-max max-w-56 -translate-x-1/2 rounded-md border bg-popover px-2.5 py-1.5 text-left text-xs text-popover-foreground shadow-md group-hover/mark:block group-focus-visible/mark:block">
        <span className="block font-medium">{when}</span>
        {tasks.slice(0, 5).map((t) => (
          <span key={t.id} className="block truncate text-muted-foreground">
            {t.title}
          </span>
        ))}
        {tasks.length > 5 && <span className="block text-muted-foreground">and {tasks.length - 5} more</span>}
      </span>
    </span>
  );
}

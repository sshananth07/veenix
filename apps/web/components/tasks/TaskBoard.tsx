import Link from "next/link";
import { Bot, Check, CircleDashed, CirclePlay, FolderKanban, Pencil, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { addDays, mytStartOfDay, type TaskAssigneeDto, type TaskDto } from "@veenix/shared";
import { completeTask, deleteTask, moveTask } from "@/actions/tasks";
import { ActionButton } from "@/components/ActionButton";
import { FormDialog } from "@/components/FormDialog";
import { cn, formatDate, initials } from "@/lib/utils";
import { TaskFormDialog, type ProjectOption } from "./TaskFormDialog";

export type Stage = "todo" | "in_progress" | "done";
export const stageOf = (t: TaskDto): Stage => (t.status === "done" ? "done" : t.startedAt ? "in_progress" : "todo");

const time = (d: Date) => new Intl.DateTimeFormat("en-MY", { timeZone: "Asia/Kuala_Lumpur", hour: "numeric", minute: "2-digit" }).format(d);

/** How a due date reads on a card: overdue and today stand out, the rest is quiet. */
export function dueInfo(t: TaskDto, now = new Date()): { text: string; tone: "overdue" | "today" | "soon" | "plain" } | null {
  if (t.status === "done") return t.doneAt ? { text: `Done ${formatDate(t.doneAt)}`, tone: "plain" } : null;
  if (!t.dueAt) return null;
  const due = new Date(t.dueAt);
  const today = mytStartOfDay(now);
  if (due < now) return { text: `Overdue · ${due < today ? formatDate(due) : time(due)}`, tone: "overdue" };
  if (due < addDays(today, 1)) return { text: `Today, ${time(due)}`, tone: "today" };
  if (due < addDays(today, 2)) return { text: `Tomorrow, ${time(due)}`, tone: "soon" };
  return { text: formatDate(due), tone: "plain" };
}

const DUE_TONE = {
  overdue: "bg-red-50 text-red-700 ring-red-200",
  today: "bg-amber-50 text-amber-800 ring-amber-200",
  soon: "bg-primary/5 text-primary ring-primary/15",
  plain: "bg-muted text-muted-foreground ring-transparent",
};

const LANES: { stage: Stage; label: string; empty: string; dot: string }[] = [
  { stage: "todo", label: "To do", empty: "Nothing waiting. New tasks land here.", dot: "bg-slate-400" },
  { stage: "in_progress", label: "In progress", empty: "Press Start on a task when work begins.", dot: "bg-primary" },
  { stage: "done", label: "Done", empty: "Finished tasks from the last 60 days show here.", dot: "bg-emerald-500" },
];

const DONE_SHOWN = 12;

type BoardProps = { tasks: TaskDto[]; canWrite: boolean; assignees: TaskAssigneeDto[]; projects: ProjectOption[]; showAssignee: boolean };

/** Three lanes by stage. Open lanes are sorted by due date (overdue first), Done by when it was finished. */
export function TaskBoard({ tasks, ...rest }: BoardProps) {
  const now = new Date();
  const byDue = (a: TaskDto, b: TaskDto) => (a.dueAt ? new Date(a.dueAt).getTime() : Infinity) - (b.dueAt ? new Date(b.dueAt).getTime() : Infinity);
  const lanes = {
    todo: tasks.filter((t) => stageOf(t) === "todo").sort(byDue),
    in_progress: tasks.filter((t) => stageOf(t) === "in_progress").sort(byDue),
    done: tasks.filter((t) => t.status === "done").sort((a, b) => new Date(b.doneAt ?? 0).getTime() - new Date(a.doneAt ?? 0).getTime()),
  };
  return (
    <div className="grid items-start gap-4 @4xl:grid-cols-3">
      {LANES.map((lane) => {
        const all = lanes[lane.stage];
        const shown = lane.stage === "done" ? all.slice(0, DONE_SHOWN) : all;
        return (
          <section key={lane.stage} aria-labelledby={`lane-${lane.stage}`} className="rounded-xl bg-muted/60 p-2.5">
            <h2 id={`lane-${lane.stage}`} className="flex items-center gap-2 px-1.5 pt-1 pb-2.5 text-sm font-semibold">
              <span className={cn("size-2 rounded-full", lane.dot)} aria-hidden />
              {lane.label}
              <span className="ml-auto rounded-full bg-background px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{all.length}</span>
            </h2>
            {shown.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border/80 px-3 py-6 text-center text-xs text-muted-foreground">{lane.empty}</p>
            ) : (
              <ul className="grid gap-2">
                {shown.map((t) => (
                  <TaskCard key={t.id} task={t} now={now} {...rest} />
                ))}
              </ul>
            )}
            {all.length > shown.length && (
              <p className="px-1.5 pt-2.5 text-xs text-muted-foreground">and {all.length - shown.length} more finished in the last 60 days</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function TaskCard({ task: t, now, canWrite, assignees, projects, showAssignee }: Omit<BoardProps, "tasks"> & { task: TaskDto; now: Date }) {
  const stage = stageOf(t);
  const due = dueInfo(t, now);
  const iconButton = "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <li className={cn("group rounded-lg border bg-card p-3 shadow-xs transition-shadow hover:shadow-sm", due?.tone === "overdue" && "border-red-200")}>
      <div className="flex items-start gap-2">
        <p className={cn("min-w-0 flex-1 text-sm font-medium leading-snug", stage === "done" && "text-muted-foreground line-through decoration-muted-foreground/50")}>{t.title}</p>
        {canWrite && (
          <div className="-mt-1 -mr-1 flex shrink-0">
            <TaskFormDialog
              task={t}
              assignees={assignees}
              projects={projects}
              trigger={
                <button type="button" className={iconButton} aria-label={`Edit ${t.title}`}>
                  <Pencil className="size-3.5" />
                </button>
              }
            />
            <FormDialog
              destructive
              title={`Delete "${t.title}"?`}
              description="This cannot be undone."
              submitLabel="Delete task"
              action={deleteTask.bind(null, t.id)}
              trigger={
                <button type="button" className={cn(iconButton, "hover:bg-red-50 hover:text-red-600")} aria-label={`Delete ${t.title}`}>
                  <Trash2 className="size-3.5" />
                </button>
              }
            />
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
        {due && <span className={cn("rounded-md px-1.5 py-0.5 font-medium ring-1 ring-inset tabular-nums", DUE_TONE[due.tone])}>{due.text}</span>}
        {t.projectId && (
          <Link href={`/projects/${t.projectId}?tab=updates`} className="flex min-w-0 items-center gap-1 rounded-md px-1 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            <FolderKanban className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{t.projectName ?? "Project"}</span>
          </Link>
        )}
        {t.fromAssistant && (
          <span className="flex items-center gap-1 px-1 text-muted-foreground" title="Created by VeenBot">
            <Bot className="size-3" aria-hidden />
            <span className="sr-only">From VeenBot</span>
          </span>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2">
        {showAssignee &&
          (t.assigneeName ? (
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={`For ${t.assigneeName}`}>
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">{initials(t.assigneeName)}</span>
              <span className="truncate">{t.assigneeName}</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CircleDashed className="size-6 shrink-0 stroke-1 text-muted-foreground/60" aria-hidden />
              Unassigned
            </span>
          ))}
        <div className="ml-auto flex shrink-0 gap-1">
          {canWrite && stage === "todo" && (
            <ActionButton variant="outline" size="sm" className="h-7 px-2 text-xs" action={moveTask.bind(null, t.id, "in_progress")} pendingLabel="Starting...">
              <CirclePlay className="size-3.5" /> Start
            </ActionButton>
          )}
          {canWrite && stage === "in_progress" && (
            <ActionButton variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" action={moveTask.bind(null, t.id, "todo")} pendingLabel="Moving..." aria-label={`Move ${t.title} back to To do`}>
              <Undo2 className="size-3.5" />
            </ActionButton>
          )}
          {stage !== "done" ? (
            <ActionButton variant="outline" size="sm" className="h-7 px-2 text-xs" action={completeTask.bind(null, t.id)} pendingLabel="Saving...">
              <Check className="size-3.5" /> Done
            </ActionButton>
          ) : (
            canWrite && (
              <ActionButton variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" action={moveTask.bind(null, t.id, "todo")} pendingLabel="Reopening...">
                <RotateCcw className="size-3.5" /> Reopen
              </ActionButton>
            )
          )}
        </div>
      </div>
    </li>
  );
}

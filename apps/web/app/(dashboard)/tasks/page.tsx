import Link from "next/link";
import { CalendarRange, Columns3, Plus } from "lucide-react";
import { can, type ProjectListItemDto, type TaskAssigneeDto, type TaskDto } from "@veenix/shared";
import { api } from "@/lib/api";
import { requireOrg } from "@/lib/session";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Button } from "@/components/ui/button";
import { TaskBoard } from "@/components/tasks/TaskBoard";
import { TaskFormDialog } from "@/components/tasks/TaskFormDialog";
import { TaskOverview } from "@/components/tasks/TaskOverview";
import { TaskTimeline } from "@/components/tasks/TaskTimeline";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Search = { scope?: string; view?: string };

/** Mine/Team and Board/Timeline live in the URL, so a view can be bookmarked or shared. */
export default async function TasksPage(props: { searchParams: Promise<Search> }) {
  const q = await props.searchParams;
  const scope = q.scope === "team" ? "team" : "mine";
  const view = q.view === "timeline" ? "timeline" : "board";
  const { role } = await requireOrg();
  const canWrite = can(role, "task:write");
  const [tasks, assignees, projectList] = await Promise.all([
    api<TaskDto[]>(`/tasks?board=${scope}`),
    canWrite ? api<TaskAssigneeDto[]>("/tasks/assignees") : Promise.resolve([]),
    canWrite && can(role, "project:read") ? api<ProjectListItemDto[]>("/projects") : Promise.resolve([]),
  ]);
  const projects = projectList.filter((p) => p.stage !== "CANCELLED").map((p) => ({ id: p.id, name: p.name }));
  const href = (over: Partial<Search>) => `/tasks?${new URLSearchParams({ scope, view, ...over })}`;
  const segment = (on: boolean) =>
    cn(
      "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
      on ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
    );

  return (
    <div className="space-y-6">
      <LiveRefresh />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Tasks</h1>
          <p className="mt-1 text-muted-foreground">
            {scope === "team" ? "Everyone's tasks you can see, across your projects." : "Tasks assigned to you, and ones you created for nobody in particular."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Whose tasks" className="flex rounded-lg bg-muted p-1">
            <Link href={href({ scope: "mine" })} aria-current={scope === "mine" ? "page" : undefined} className={segment(scope === "mine")}>
              Mine
            </Link>
            <Link href={href({ scope: "team" })} aria-current={scope === "team" ? "page" : undefined} className={segment(scope === "team")}>
              Team
            </Link>
          </nav>
          {canWrite && (
            <TaskFormDialog
              assignees={assignees}
              projects={projects}
              trigger={
                <Button>
                  <Plus className="size-4" /> New task
                </Button>
              }
            />
          )}
        </div>
      </div>

      <TaskOverview tasks={tasks} team={scope === "team"} />

      <div className="space-y-4">
        <nav aria-label="View" className="flex w-fit rounded-lg bg-muted p-1">
          <Link href={href({ view: "board" })} aria-current={view === "board" ? "page" : undefined} className={segment(view === "board")}>
            <Columns3 className="size-4" aria-hidden /> Board
          </Link>
          <Link href={href({ view: "timeline" })} aria-current={view === "timeline" ? "page" : undefined} className={segment(view === "timeline")}>
            <CalendarRange className="size-4" aria-hidden /> Timeline
          </Link>
        </nav>
        {view === "board" ? (
          <TaskBoard tasks={tasks} canWrite={canWrite} assignees={assignees} projects={projects} showAssignee={scope === "team" || tasks.some((t) => t.assigneeId)} />
        ) : (
          <TaskTimeline tasks={tasks} />
        )}
      </div>
    </div>
  );
}

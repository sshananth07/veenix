import type { TaskAssigneeDto, TaskDto } from "@veenix/shared";
import { createTask, updateTask } from "@/actions/tasks";
import { FormDialog } from "@/components/FormDialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type ProjectOption = { id: string; name: string };

/** "YYYY-MM-DDTHH:mm" in Malaysian time, for <input type="datetime-local">. Malaysia is UTC+8 all year. */
const toLocalInput = (d: Date | string | null) => (d ? new Date(new Date(d).getTime() + 8 * 3_600_000).toISOString().slice(0, 16) : "");

/** New task, or edit one: title, due date, who it's for and which project. */
export function TaskFormDialog({
  task,
  trigger,
  assignees,
  projects,
}: {
  task?: TaskDto;
  trigger: React.ReactNode;
  assignees: TaskAssigneeDto[];
  projects: ProjectOption[];
}) {
  return (
    <FormDialog
      trigger={trigger}
      title={task ? "Edit task" : "New task"}
      description={task ? undefined : "Assign it to someone, or leave it with nobody in particular."}
      submitLabel={task ? "Save changes" : "Create task"}
      action={task ? updateTask.bind(null, task.id) : createTask}
    >
      <Field label="Task" htmlFor="title" required>
        <Input id="title" name="title" defaultValue={task?.title} placeholder="e.g. Order tiles for the kitchen" maxLength={200} required autoFocus />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assign to" htmlFor="assigneeId">
          <Select name="assigneeId" defaultValue={task?.assigneeId ?? "none"}>
            <SelectTrigger id="assigneeId">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nobody in particular</SelectItem>
              {assignees.map((a) => (
                <SelectItem key={a.userId} value={a.userId}>
                  {a.name || "Unnamed member"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Due" htmlFor="dueAt" hint="Malaysian time">
          <Input id="dueAt" name="dueAt" type="datetime-local" defaultValue={toLocalInput(task?.dueAt ?? null)} />
        </Field>
      </div>
      <Field label="Project" htmlFor="projectId">
        <Select name="projectId" defaultValue={task?.projectId ?? "none"}>
          <SelectTrigger id="projectId">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No project</SelectItem>
            {projects.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </FormDialog>
  );
}

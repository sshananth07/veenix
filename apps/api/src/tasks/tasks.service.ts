import { Injectable } from "@nestjs/common";
import { Types } from "mongoose";
import { can, type TaskAssigneeDto, type Role, type TaskDto, type TaskInput, type TaskPatchInput } from "@veenix/shared";
import { audit } from "../audit/audit";
import { ctx } from "../common/context";
import { forbidden, notFound, rule } from "../common/errors";
import { tx } from "../common/tx";
import { enqueue } from "../jobs/jobs";
import { changed } from "../live/live";
import { LeadModel } from "../leads/lead.model";
import { MembershipModel } from "../orgs/membership.model";
import { loadProject, ProjectModel } from "../projects/project.model";
import { UserModel } from "../users/user.model";
import { TaskModel } from "./task.model";

/** What a user may see: everything, or for project-scoped roles their own tasks plus tasks on their projects. */
export function taskScope(): object {
  const c = ctx();
  if (c.projectScope === "all") return {};
  return { $or: [{ assigneeId: c.userId }, { createdBy: c.userId }, { projectId: { $in: c.projectScope } }] };
}

/** Tasks that are mine: assigned to me, or created by me with no assignee. */
export const myTasks = () => ({ $or: [{ assigneeId: ctx().userId }, { createdBy: ctx().userId, assigneeId: null }] });

async function loadTask(id: Types.ObjectId) {
  const t = await TaskModel.findOne({ _id: id, ...taskScope() });
  if (!t) throw notFound("Task");
  return t;
}

async function checkAssignee(userId: string) {
  if (!(await MembershipModel.exists({ orgId: ctx().orgId, userId: new Types.ObjectId(userId), status: "active" }))) {
    throw rule("The assignee must be a member of this organization");
  }
}

/** An hour before it's due; the handler checks the task is still open and still due then, so a reschedule just queues its own. */
async function remindBefore(t: { _id: Types.ObjectId; dueAt?: Date | null }) {
  if (t.dueAt && t.dueAt > new Date()) await enqueue("assistant.reminder", { taskId: String(t._id), dueAt: t.dueAt.toISOString() }, new Date(t.dueAt.getTime() - 3_600_000));
}

const BOARD_DONE_DAYS = 60; // enough for the board's 8-week open-vs-closed chart

@Injectable()
export class TasksService {
  async create(input: TaskInput, source?: { messageId: Types.ObjectId }): Promise<{ id: string }> {
    return tx(async () => {
      const c = ctx();
      if (input.assigneeId) await checkAssignee(input.assigneeId);
      if (input.projectId) await loadProject(input.projectId); // 404 outside scope
      if (input.leadId) {
        if (!can(c.role as Role, "lead:read")) throw forbidden();
        if (!(await LeadModel.exists({ _id: input.leadId }))) throw notFound("Lead");
      }
      const [t] = await TaskModel.create([{ ...input, createdBy: c.userId, messageId: source?.messageId ?? null }]);
      await remindBefore(t);
      await audit("task.create", "task", t._id, { messageId: source?.messageId }, t.projectId ?? undefined);
      if (t.projectId) changed({ kind: "project", projectId: String(t.projectId) });
      return { id: String(t._id) };
    });
  }

  async complete(id: Types.ObjectId) {
    await tx(async () => {
      const t = await loadTask(id);
      t.set({ status: "done", doneAt: new Date() });
      await t.save();
      await audit("task.complete", "task", t._id, undefined, t.projectId ?? undefined);
      if (t.projectId) changed({ kind: "project", projectId: String(t.projectId) });
    });
  }

  /** Edits a task or moves it on the board. Moving back from done reopens it. */
  async update(id: Types.ObjectId, patch: TaskPatchInput) {
    await tx(async () => {
      const t = await loadTask(id);
      const before = t.projectId;
      if (patch.assigneeId) await checkAssignee(patch.assigneeId);
      if (patch.projectId) await loadProject(patch.projectId); // 404 outside scope
      const { stage, ...fields } = patch;
      t.set(fields);
      if (stage === "done") t.set({ status: "done", doneAt: t.doneAt ?? new Date() });
      else if (stage) t.set({ status: "open", doneAt: null, startedAt: stage === "in_progress" ? (t.startedAt ?? new Date()) : null });
      const rescheduled = t.isModified("dueAt");
      await t.save();
      if (rescheduled) await remindBefore(t);
      await audit("task.update", "task", t._id, { fields: Object.keys(patch) }, t.projectId ?? undefined);
      for (const p of new Set([before, t.projectId].filter(Boolean).map(String))) changed({ kind: "project", projectId: p });
    });
  }

  /** The Tasks board: open tasks and those done in the last 60 days, mine or everyone's I may see. */
  async board(scope: "mine" | "team"): Promise<TaskDto[]> {
    const who = scope === "team" ? taskScope() : myTasks();
    const since = new Date(Date.now() - BOARD_DONE_DAYS * 86_400_000);
    const [open, done] = await Promise.all([
      TaskModel.find({ ...who, status: "open" }).sort({ dueAt: 1, createdAt: 1 }).limit(300).lean(),
      TaskModel.find({ ...who, status: "done", doneAt: { $gte: since } }).sort({ doneAt: -1 }).limit(500).lean(),
    ]);
    return toDtos([...open, ...done]);
  }

  /** Who a task can be assigned to: active members, names only. */
  async assignees(): Promise<TaskAssigneeDto[]> {
    const ms = await MembershipModel.find({ orgId: ctx().orgId, status: "active" }).select("userId").lean();
    const users = await UserModel.find({ _id: { $in: ms.map((m) => m.userId) } }).select("name").sort({ name: 1 }).lean();
    return users.map((u) => ({ userId: String(u._id), name: u.name }));
  }

  async remove(id: Types.ObjectId) {
    await tx(async () => {
      const t = await loadTask(id);
      await TaskModel.deleteOne({ _id: t._id });
      await audit("task.remove", "task", t._id, undefined, t.projectId ?? undefined);
      if (t.projectId) changed({ kind: "project", projectId: String(t.projectId) });
    });
  }

  /** Open tasks assigned to me, or created by me with no assignee; then the last 20 done. */
  async listMine(): Promise<TaskDto[]> {
    const mine = myTasks();
    const [open, done] = await Promise.all([
      TaskModel.find({ ...mine, status: "open" }).sort({ dueAt: 1, createdAt: 1 }).limit(200).lean(),
      TaskModel.find({ ...mine, status: "done" }).sort({ doneAt: -1 }).limit(20).lean(),
    ]);
    return toDtos([...open, ...done]);
  }

  async listForProject(projectId: Types.ObjectId): Promise<TaskDto[]> {
    await loadProject(projectId);
    return toDtos(await TaskModel.find({ projectId, ...taskScope() }).sort({ status: -1, dueAt: 1 }).limit(200).lean());
  }
}

type Lean = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function toDtos(rows: Lean[]): Promise<TaskDto[]> {
  const [users, projects] = await Promise.all([
    UserModel.find({ _id: { $in: rows.map((r) => r.assigneeId).filter(Boolean) } }).select("name").lean(),
    ProjectModel.find({ _id: { $in: rows.map((r) => r.projectId).filter(Boolean) } }).select("name").lean(),
  ]);
  const name = (list: { _id: Types.ObjectId; name: string }[], id: Types.ObjectId | null) => (id ? list.find((x) => x._id.equals(id))?.name ?? null : null);
  return rows.map((r) => ({
    id: String(r._id), title: r.title, status: r.status, dueAt: r.dueAt, assigneeId: r.assigneeId ? String(r.assigneeId) : null,
    assigneeName: name(users, r.assigneeId), projectId: r.projectId ? String(r.projectId) : null, projectName: name(projects, r.projectId),
    leadId: r.leadId ? String(r.leadId) : null, fromAssistant: !!r.messageId, createdAt: r.createdAt,
    doneAt: r.doneAt ?? null, startedAt: r.startedAt ?? null,
  }));
}

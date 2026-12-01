import { Types } from "mongoose";
import { z } from "zod";
import { ASSIGNABLE_ROLES, getPackages, MY_TZ, PROJECT_STAGE_LABEL, PROJECT_STAGES, SITE_UPDATE_KINDS, siteUpdateInput, stageChecklist, taskInput, taskPatchInput, type ProjectStage } from "@veenix/shared";
import { audit } from "../audit/audit";
import { ctx } from "../common/context";
import { notFound, rule } from "../common/errors";
import { loadProject } from "../projects/project.model";
import { ProjectsService } from "../projects/projects.service";
import { UserModel } from "../users/user.model";
import { defineApprovalAction } from "./pending";
import { search } from "../search/search";
import { TaskModel } from "../tasks/task.model";
import { taskScope, TasksService } from "../tasks/tasks.service";
import { UpdatesService } from "../updates/updates.service";
import { LeadModel } from "../leads/lead.model";
import { cardLine, defineTool } from "./tools";

const projects = new ProjectsService();

// For approval cards: names, not ids.
const projectName = async (projectId: string | null) => {
  if (!projectId) return null;
  const p = await loadProject(projectId).catch(() => null);
  return p ? `${p.name} (${p.code})` : "A project you can't see";
};
const memberName = async (userId: string | null) => (userId ? ((await UserModel.findById(userId).select("name").lean())?.name ?? "Unknown member") : null);
const taskTitle = async (taskId: string) => (await TaskModel.findOne({ _id: taskId, ...taskScope() }).select("title").lean())?.title ?? "A task you can't see";
const updates = new UpdatesService();
const tasks = new TasksService();

const id = z.string().regex(/^[a-f\d]{24}$/i, "Use an id from a tool result");
const json = (v: unknown) => JSON.stringify(v);

defineTool({
  name: "search_records",
  description: "Find projects, leads, vendors, quotations, POs and invoices by name, code, client or address. Use it to get ids before other tools.",
  input: z.strictObject({ query: z.string().trim().min(1).max(200) }),
  permission: null,
  level: "read",
  run: async ({ query }) => ({ content: json(await search(query)) }),
});

defineTool({
  name: "get_project",
  description: "A project's name, code, stage, client, work items, assigned staff, procurement packages with their vendor quote ids, PO and payment milestone ids, and the client's payment milestones (milestoneId, to raise an invoice) with their invoice ids and balances. Money is in sen.",
  input: z.strictObject({ projectId: id }),
  permission: "project:read",
  level: "read",
  run: async ({ projectId }) => {
    const p = await projects.detail(new Types.ObjectId(projectId));
    return {
      content: json({
        id: p.id, name: p.name, code: p.code, stage: p.stage, clientName: p.clientName, siteAddress: p.siteAddress,
        workItems: p.workItems.map((w) => w.name),
        packages: getPackages(p).map((k) => ({
          bomItemId: k.bom.id, item: k.bom.workPackage, description: k.bom.description, stage: k.stage,
          quotes: (k.rfq?.quotes ?? []).map((q) => ({ quoteId: q.id, vendor: q.vendor.name, received: !!q.receivedAt, quotedPriceSen: q.receivedAt ? q.quotedPrice : null })),
          po: !k.po ? null : {
            poId: k.po.id, code: k.po.code, vendor: k.po.vendor.name, amountSen: k.po.amount,
            milestones: k.po.milestones.map((m) => ({ milestoneId: m.id, label: m.label, pct: m.pct, amountSen: m.amount, status: m.status, paidSen: m.paidAmount ?? 0, owedSen: m.amount - (m.paidAmount ?? 0) })),
          },
        })),
        assignees: p.assignees.map((a) => ({ userId: a.userId, name: a.name, role: a.role })),
        // Whitelisted on purpose: no payment references, who recorded them, or e-invoice ids.
        clientMilestones: p.milestones.map((m) => ({
          milestoneId: m.id, name: m.name, amountSen: m.amount, status: m.status,
          invoice: m.invoice && {
            invoiceId: m.invoice.id, code: m.invoice.code, status: m.invoice.status, dueDate: m.invoice.dueDate,
            paidSen: m.invoice.paidAmount, balanceSen: m.invoice.amount + m.invoice.sstAmount - m.invoice.paidAmount,
          },
        })),
      }),
    };
  },
});

defineTool({
  name: "list_my_tasks",
  description: "The user's open tasks and recently completed ones.",
  input: z.strictObject({}),
  permission: null,
  level: "read",
  run: async () => ({ content: json(await tasks.listMine()) }),
});

defineTool({
  name: "add_project_update",
  description: "Record what happened on site: progress, an issue, a material request or a delivery. Set attachPhotos to attach the photos sent with this message.",
  input: z.strictObject({ projectId: id, kind: z.enum(SITE_UPDATE_KINDS), text: z.string().trim().min(1).max(4000), attachPhotos: z.boolean() }),
  permission: "update:write",
  level: "apply",
  run: async ({ projectId, kind, text, attachPhotos }, c) => {
    const photos = attachPhotos ? c.attachments.filter((a) => a.kind === "photo").map(({ key, name }) => ({ key, name })) : [];
    const { id: updateId } = await updates.add(siteUpdateInput.parse({ projectId, kind, text, photos }), { messageId: c.messageId });
    return { content: `Added a ${kind.replace("_", " ")} update${photos.length ? ` with ${photos.length} photo(s)` : ""}.`, undo: { updateId } };
  },
  describe: async ({ projectId, kind, text, attachPhotos }) => ({
    title: "Add a site update",
    lines: [...cardLine("Project", await projectName(projectId)), ...cardLine("Kind", kind.replace("_", " ")), ...cardLine("Update", text), ...cardLine("Photos", attachPhotos ? "The photos sent with this message" : null)],
  }),
  undo: async (data) => updates.remove(new Types.ObjectId((data as { updateId: string }).updateId)),
});

// A due time as the user said it, in Malaysia time (UTC+8 all year). A day alone is 9:00 a.m.
const DEFAULT_TIME = "09:00";
const due = z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, "Use YYYY-MM-DD, with THH:MM only if the user gave a time").nullable();
function dueAt(v: string): Date {
  const [day, time = DEFAULT_TIME] = v.split("T");
  const d = new Date(`${day}T${time}:00+08:00`);
  if (Number.isNaN(d.getTime())) throw rule(`"${v}" isn't a date`);
  return d;
}
const when = (d: Date) =>
  new Intl.DateTimeFormat("en-MY", { timeZone: MY_TZ, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d).replace(",", "");
const DUE_HELP = 'due is the day as YYYY-MM-DD, adding THH:MM (24-hour, Malaysia time) only if the user gave a time: a day alone means 9:00 am, so never ask for a time.';

defineTool({
  name: "create_task",
  description: `Create a task, follow-up or reminder, optionally assigned to a member, due at a time, and linked to a project or lead. ${DUE_HELP} A task with a due time and no assignee is the user's own, and they get the reminder.`,
  input: z.strictObject({
    title: z.string().trim().min(1).max(200),
    assigneeId: id.nullable(),
    due,
    projectId: id.nullable(),
    leadId: id.nullable(),
  }),
  permission: "task:write",
  level: "apply",
  run: async ({ due: d, assigneeId, ...rest }, c) => {
    const at = d ? dueAt(d) : null;
    // Reminders go to the assignee only, so "remind me" with nobody named means the user.
    const assignee = assigneeId ?? (at ? String(ctx().userId) : null);
    const { id: taskId } = await tasks.create(taskInput.parse({ ...rest, assigneeId: assignee, dueAt: at }), { messageId: c.messageId });
    return { content: `Created the task "${rest.title}"${at ? `, due ${when(at)}` : ""}.`, undo: { taskId } };
  },
  describe: async ({ title, assigneeId, due: d, projectId, leadId }) => ({
    title: "Create a task",
    lines: [
      ...cardLine("Task", title), ...cardLine("For", await memberName(assigneeId)), ...cardLine("Due", d ? when(dueAt(d)) : null),
      ...cardLine("Project", await projectName(projectId)), ...cardLine("Lead", leadId ? ((await LeadModel.findById(leadId).select("name").lean())?.name ?? "A lead you can't see") : null),
    ],
  }),
  undo: async (data) => {
    const taskId = new Types.ObjectId((data as { taskId: string }).taskId);
    if (await TaskModel.exists({ _id: taskId, status: "done" })) throw rule("This has changed since. Open it in Veenix.");
    await tasks.remove(taskId);
  },
});

type TaskFields = { title?: string; dueAt?: string | null; assigneeId?: string | null };
const fieldsOf = (t: { title: string; dueAt?: Date | null; assigneeId?: Types.ObjectId | null }, keys: string[]): TaskFields =>
  Object.fromEntries(keys.map((k) => [k, k === "title" ? t.title : k === "dueAt" ? (t.dueAt?.toISOString() ?? null) : (t.assigneeId ? String(t.assigneeId) : null)]));

defineTool({
  name: "update_task",
  description: `Change one of the user's tasks: rename it, move it to another day or time, or give it to another member. Pass only what changes; the rest null. ${DUE_HELP} taskId from list_my_tasks, get_lead or a reminder.`,
  input: z.strictObject({ taskId: id, title: z.string().trim().min(1).max(200).nullable(), due, assigneeId: id.nullable() }),
  permission: "task:write",
  level: "apply",
  run: async ({ taskId, title, due: d, assigneeId }) => {
    const t = await TaskModel.findOne({ _id: taskId, ...taskScope() }).lean();
    if (!t) throw notFound("Task");
    const patch: TaskFields = { ...(title ? { title } : {}), ...(d ? { dueAt: dueAt(d).toISOString() } : {}), ...(assigneeId ? { assigneeId } : {}) };
    const keys = Object.keys(patch);
    if (!keys.length) throw rule("Say what to change: the title, the day or time, or who it's for.");
    await tasks.update(t._id, taskPatchInput.parse(patch));
    const said = patch.dueAt ? `Moved "${patch.title ?? t.title}" to ${when(new Date(patch.dueAt))}.` : `Updated "${patch.title ?? t.title}".`;
    return { content: said, undo: { taskId, before: fieldsOf(t, keys), after: patch } };
  },
  describe: async ({ taskId, title, due: d, assigneeId }) => ({
    title: "Change a task",
    lines: [...cardLine("Task", await taskTitle(taskId)), ...cardLine("New title", title), ...cardLine("Due", d ? when(dueAt(d)) : null), ...cardLine("For", await memberName(assigneeId))],
  }),
  undo: async (data) => {
    const { taskId, before, after } = data as { taskId: string; before: TaskFields; after: TaskFields };
    const now = await TaskModel.findById(taskId).lean();
    if (!now || JSON.stringify(fieldsOf(now, Object.keys(after))) !== JSON.stringify(after)) throw rule("This has changed since. Open it in Veenix.");
    await tasks.update(now._id, taskPatchInput.parse(before));
  },
});

defineTool({
  name: "complete_task",
  description: "Mark one of the user's tasks done, for example when they reply \"done\" to a reminder. taskId from list_my_tasks or the reminder.",
  input: z.strictObject({ taskId: id }),
  permission: null, // as in the app, any member may complete a task they can see
  level: "apply",
  run: async ({ taskId }) => {
    const t = await TaskModel.findOne({ _id: taskId, ...taskScope() }).lean();
    if (!t) throw notFound("Task");
    if (t.status === "done") throw rule(`"${t.title}" is already done.`);
    await tasks.complete(t._id);
    return { content: `Marked "${t.title}" done.`, undo: { taskId, stage: t.startedAt ? "in_progress" : "todo" } };
  },
  describe: async ({ taskId }) => ({ title: "Mark a task done", lines: cardLine("Task", await taskTitle(taskId)) }),
  undo: async (data) => {
    const { taskId, stage } = data as { taskId: string; stage: "todo" | "in_progress" };
    if (!(await TaskModel.exists({ _id: taskId, status: "done" }))) throw rule("This has changed since. Open it in Veenix.");
    await tasks.update(new Types.ObjectId(taskId), { stage });
  },
});

defineTool({
  name: "set_project_stage",
  description:
    "Move a project to another stage. Cancelling needs a reason. Completing or cancelling shows the user an approval card with the app's checklist of open money and paperwork; nothing moves until they tap it.",
  input: z.strictObject({ projectId: id, stage: z.enum(PROJECT_STAGES), cancelReason: z.string().trim().min(1).max(500).nullable() }),
  permission: "project:write",
  level: "apply",
  // Ending a job is the member's call, made on the card, never the model's.
  needsApproval: ({ stage }) => stage === "COMPLETED" || stage === "CANCELLED",
  run: async ({ projectId, stage, cancelReason }) => {
    const { previous } = await projects.setStage(new Types.ObjectId(projectId), stage, cancelReason);
    return { content: `Moved the project from ${previous.stage} to ${stage}.`, undo: { projectId, stage, previous } };
  },
  describe: async ({ projectId, stage, cancelReason }) => {
    const ending = stage === "COMPLETED" || stage === "CANCELLED";
    // The same checklist the app shows: warnings, not a block.
    const check = ending ? stageChecklist(await projects.detail(new Types.ObjectId(projectId)), stage).items : [];
    return {
      title: stage === "CANCELLED" ? "Cancel the job" : stage === "COMPLETED" ? "Complete the job" : "Change the stage",
      lines: [
        ...cardLine("Project", await projectName(projectId)), ...cardLine("Move to", PROJECT_STAGE_LABEL[stage]), ...cardLine("Reason", cancelReason),
        ...check.map((i) => ({ label: "Check first", value: i.text })),
      ],
    };
  },
  undo: async (data) => {
    const d = data as { projectId: string; stage: ProjectStage; previous: { stage: ProjectStage; cancelReason: string | null; stageEnteredAt: Date } };
    await projects.restoreStage(new Types.ObjectId(d.projectId), d.stage, d.previous);
  },
});

defineTool({
  name: "report_unsupported_request",
  description: "Call this when no tool can do what the user asked, with their request in a sentence.",
  input: z.strictObject({ request: z.string().trim().min(1).max(500) }),
  permission: null,
  level: "read",
  run: async ({ request }, c) => {
    await audit("assistant.unsupported_request", "conversation", c.conversationId, { request });
    return { content: "Noted. Tell the user this isn't available yet." };
  },
});

// ---- Action catalogue: approval cards around existing service methods ----

const assignInput = z.strictObject({ projectId: id, assignees: z.array(z.strictObject({ userId: id, role: z.enum(ASSIGNABLE_ROLES) })).max(50) });

defineApprovalAction({
  name: "assign_project_staff",
  description: "Set who is assigned to a project (project managers and site staff). Give the full new list.",
  input: assignInput,
  permission: "project:assign",
  validate: async ({ projectId, assignees }) => {
    const project = await loadProject(projectId);
    const ids = [...project.assignees.map((a) => a.userId), ...assignees.map((a) => new Types.ObjectId(a.userId))];
    const users = await UserModel.find({ _id: { $in: ids } }).select("name").lean();
    const who = (list: { userId: Types.ObjectId | string; role: string }[]) =>
      list.map((a) => `${users.find((u) => u._id.equals(a.userId))?.name || "Unknown member"} (${a.role.replace("_", " ")})`).join(", ") || "Nobody";
    return {
      title: `Assign staff to ${project.name}`,
      lines: [{ label: "Project", value: `${project.name} (${project.code})` }],
      changes: [{ label: "Assigned", before: who(project.assignees), after: who(assignees) }],
      missing: [],
      link: `/projects/${projectId}`,
    };
  },
  apply: async ({ projectId, assignees }) => {
    await projects.setAssignees(new Types.ObjectId(projectId), { assignees });
    return { assigned: assignees.length };
  },
});

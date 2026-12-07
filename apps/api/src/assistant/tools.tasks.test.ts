import { beforeAll, describe, expect, it } from "vitest";
import "./tools.project";
import { executeTool } from "./tools";
import { undoToolCall } from "./pending";
import { AssistantToolCallModel } from "./models";
import { TaskModel } from "../tasks/task.model";
import { MembershipModel } from "../orgs/membership.model";
import { asOrg, newId } from "../../test/ctx";

const org = newId(), user = newId();
const as = <T>(fn: () => Promise<T>, over = {}) => asOrg(org, fn, { userId: user, ...over });
const complete = (taskId: unknown, over = {}) =>
  as(() => executeTool({ conversationId: newId(), messageId: newId(), attachments: [] }, { id: String(newId()), name: "complete_task", input: { taskId: String(taskId) } }), over);
const task = (over: object = {}) => as(async () => (await TaskModel.create([{ title: "Call Tan", createdBy: user, assigneeId: user, ...over }]))[0]);

describe("complete_task", () => {
  it("marks the task done, and undo reopens it where it was", async () => {
    const t = await task({ startedAt: new Date() });
    const r = await complete(t._id);
    expect(r).toMatchObject({ isError: false, content: 'Marked "Call Tan" done.' });
    expect(await as(() => TaskModel.findById(t._id).lean())).toMatchObject({ status: "done" });

    const call = (await as(() => AssistantToolCallModel.findOne({ toolName: "complete_task" }).sort({ _id: -1 }).lean()))!;
    await as(() => undoToolCall(call._id));
    const back = (await as(() => TaskModel.findById(t._id).lean()))!;
    expect(back).toMatchObject({ status: "open", doneAt: null });
    expect(back.startedAt).not.toBeNull(); // it was in progress, so it goes back to in progress
  });

  it("says so when the task is already done", async () => {
    const t = await task({ status: "done", doneAt: new Date() });
    expect(await complete(t._id)).toMatchObject({ isError: true, content: '"Call Tan" is already done.' });
  });

  it("can't touch a task the member can't see", async () => {
    const t = await task({ createdBy: newId(), assigneeId: newId(), projectId: newId() });
    expect(await complete(t._id, { role: "site_staff", projectScope: [] })).toMatchObject({ isError: true, content: expect.stringContaining("not found") });
    expect(await as(() => TaskModel.findById(t._id).lean())).toMatchObject({ status: "open" });
  });
});

const call = (name: string, input: object, over = {}) =>
  as(() => executeTool({ conversationId: newId(), messageId: newId(), attachments: [] }, { id: String(newId()), name, input }), over);
const lastCall = (name: string) => as(async () => (await AssistantToolCallModel.findOne({ toolName: name }).sort({ _id: -1 }).lean())!);

describe("create_task due times", () => {
  beforeAll(() => MembershipModel.create({ orgId: org, userId: user, role: "owner" }));
  const create = (title: string, due: string | null, assigneeId: string | null = null) => call("create_task", { title, assigneeId, due, projectId: null, leadId: null });

  it("a day alone is 9:00 am Malaysia time, and a reminder task with nobody named is the user's", async () => {
    const r = await create("Order tiles", "2026-11-27");
    expect(r).toMatchObject({ isError: false, content: 'Created the task "Order tiles", due Fri 27 Nov, 9:00 am.' });
    const t = (await as(() => TaskModel.findOne({ title: "Order tiles" }).lean()))!;
    expect(t.dueAt?.toISOString()).toBe("2026-11-27T01:00:00.000Z");
    expect(t.assigneeId).toEqual(user);
  });

  it("keeps a stated time, and leaves a task with no due time unassigned", async () => {
    await create("Call Ismail", "2026-11-24T16:00");
    expect((await as(() => TaskModel.findOne({ title: "Call Ismail" }).lean()))!.dueAt?.toISOString()).toBe("2026-11-24T08:00:00.000Z");
    await create("Someday", null);
    expect((await as(() => TaskModel.findOne({ title: "Someday" }).lean()))!.assigneeId ?? null).toBeNull();
  });
});

describe("update_task", () => {
  const update = (taskId: unknown, change: object, over = {}) => call("update_task", { taskId: String(taskId), title: null, due: null, assigneeId: null, ...change }, over);

  it("reschedules the task, and undo puts the old time back", async () => {
    const t = await task({ title: "Order tiles", dueAt: new Date("2026-11-27T01:00:00Z") });
    expect(await update(t._id, { due: "2026-11-30T15:00" })).toMatchObject({ isError: false, content: 'Moved "Order tiles" to Mon 30 Nov, 3:00 pm.' });
    expect((await as(() => TaskModel.findById(t._id).lean()))!.dueAt?.toISOString()).toBe("2026-11-30T07:00:00.000Z");
    await as(async () => undoToolCall((await lastCall("update_task"))._id));
    expect((await as(() => TaskModel.findById(t._id).lean()))!.dueAt?.toISOString()).toBe("2026-11-27T01:00:00.000Z");
  });

  it("won't undo over a later change", async () => {
    const t = await task({ title: "Send quote" });
    await update(t._id, { title: "Send the revised quote" });
    await as(() => TaskModel.updateOne({ _id: t._id }, { $set: { title: "Changed in the app" } }));
    await expect(as(async () => undoToolCall((await lastCall("update_task"))._id))).rejects.toThrow("This has changed since");
  });

  it("asks what to change, and can't touch a task the member can't see", async () => {
    const t = await task();
    expect(await update(t._id, {})).toMatchObject({ isError: true, content: expect.stringContaining("Say what to change") });
    const hidden = await task({ createdBy: newId(), assigneeId: newId(), projectId: newId() });
    expect(await update(hidden._id, { title: "x" }, { role: "site_staff", projectScope: [] })).toMatchObject({ isError: true, content: expect.stringContaining("not found") });
  });
});

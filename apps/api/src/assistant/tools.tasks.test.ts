import { describe, expect, it } from "vitest";
import "./tools.project";
import { executeTool } from "./tools";
import { undoToolCall } from "./pending";
import { AssistantToolCallModel } from "./models";
import { TaskModel } from "../tasks/task.model";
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

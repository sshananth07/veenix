import { describe, expect, it } from "vitest";
import { MembershipModel } from "../orgs/membership.model";
import { UserModel } from "../users/user.model";
import { asOrg, newId } from "../../test/ctx";
import { TaskModel } from "./task.model";
import { TasksService } from "./tasks.service";

const org = newId(), owner = newId(), staff = newId(), outsider = newId();
const svc = new TasksService();
const asOwner = <T>(fn: () => Promise<T>) => asOrg(org, fn, { userId: owner });
const asStaff = <T>(fn: () => Promise<T>) => asOrg(org, fn, { userId: staff, role: "site_staff", projectScope: [] });
const stored = (id: string) => asOwner(() => TaskModel.findById(id).lean());

describe("tasks board", () => {
  it("moves a task through to do, in progress and done, and back", async () => {
    const { id } = await asOwner(() => svc.create({ title: "Order tiles", assigneeId: null, dueAt: null, projectId: null, leadId: null }));
    const oid = TaskModel.castObject({ _id: id })._id;
    await asOwner(() => svc.update(oid, { stage: "in_progress" }));
    const started = (await stored(id))!;
    expect(started).toMatchObject({ status: "open", doneAt: null });
    expect(started.startedAt).toBeInstanceOf(Date);

    await asOwner(() => svc.update(oid, { stage: "done" }));
    expect(await stored(id)).toMatchObject({ status: "done", startedAt: started.startedAt });

    await asOwner(() => svc.update(oid, { stage: "todo" }));
    expect(await stored(id)).toMatchObject({ status: "open", doneAt: null, startedAt: null });
  });

  it("edits the title, due date and assignee, and refuses someone outside the organisation", async () => {
    await MembershipModel.create([{ orgId: org, userId: staff, role: "site_staff" }]);
    const { id } = await asOwner(() => svc.create({ title: "Measure", assigneeId: null, dueAt: null, projectId: null, leadId: null }));
    const oid = TaskModel.castObject({ _id: id })._id;
    const due = new Date(Date.now() + 2 * 86_400_000);
    await asOwner(() => svc.update(oid, { title: "Measure the kitchen", dueAt: due, assigneeId: String(staff) }));
    expect(await stored(id)).toMatchObject({ title: "Measure the kitchen", dueAt: due, assigneeId: staff });
    await expect(asOwner(() => svc.update(oid, { assigneeId: String(outsider) }))).rejects.toThrow("member of this organization");
  });

  it("shows mine or the team's, with done tasks from the last 60 days only", async () => {
    const old = new Date(Date.now() - 61 * 86_400_000), recent = new Date(Date.now() - 5 * 86_400_000);
    await asOwner(() => TaskModel.create([
      { title: "mine open", createdBy: owner },
      { title: "staff open", createdBy: owner, assigneeId: staff },
      { title: "done recently", createdBy: owner, status: "done", doneAt: recent },
      { title: "done long ago", createdBy: owner, status: "done", doneAt: old },
    ]));
    const mine = (await asOwner(() => svc.board("mine"))).map((t) => t.title);
    expect(mine).toEqual(expect.arrayContaining(["mine open", "done recently"]));
    expect(mine).not.toContain("staff open");
    expect(mine).not.toContain("done long ago");
    expect((await asOwner(() => svc.board("team"))).map((t) => t.title)).toContain("staff open");
    // Site staff on no projects see only their own, even on the team board.
    expect((await asStaff(() => svc.board("team"))).map((t) => t.title).sort()).toEqual(["Measure the kitchen", "staff open"]);
  });

  it("lists assignees by name, without emails", async () => {
    await UserModel.create([{ _id: staff, name: "Siti", email: "siti@example.com", authSubject: "auth|siti" }]);
    const list = await asOwner(() => svc.assignees());
    expect(list).toContainEqual({ userId: String(staff), name: "Siti" });
    expect(JSON.stringify(list)).not.toContain("@");
  });
});

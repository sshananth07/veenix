import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { memberCtx, runAsMember } from "./member-ctx";
import { MembershipModel } from "../orgs/membership.model";
import { OrgModel } from "../orgs/org.model";
import { newId } from "../../test/ctx";

const org = newId(), staff = newId(), removed = newId(), assigned = newId();

describe("memberCtx", () => {
  it("a removed member gets null and runAsMember doesn't run", async () => {
    await MembershipModel.create({ orgId: org, userId: removed, role: "owner", status: "removed" });
    expect(await memberCtx(org, removed)).toBe("not_a_member");
    let ran = false;
    expect(await runAsMember(org, removed, async () => { ran = true; })).toBe("not_a_member");
    expect(ran).toBe(false);
  });

  it("site staff get only their assigned projects", async () => {
    await MembershipModel.create({ orgId: org, userId: staff, role: "site_staff" });
    await mongoose.connection.collection("projects").insertMany([
      { _id: assigned, orgId: org, assignees: [{ userId: staff, role: "site_staff" }] },
      { _id: newId(), orgId: org, assignees: [] },
    ]);
    expect((await memberCtx(org, staff))!.projectScope).toEqual([assigned]);
  });

  it("an inactive firm refuses its members everywhere", async () => {
    const firm = newId(), owner = newId();
    await OrgModel.create({ _id: firm, companyName: "Paused", createdBy: owner, status: "suspended" });
    await MembershipModel.create({ orgId: firm, userId: owner, role: "owner" });
    let ran = false;
    for (const status of ["suspended", "deleting"]) {
      await OrgModel.updateOne({ _id: firm }, { $set: { status } });
      expect(await memberCtx(firm, owner)).toBe("org_inactive");
      expect(await runAsMember(firm, owner, async () => { ran = true; })).toBe("org_inactive");
    }
    expect(ran).toBe(false);
    await OrgModel.updateOne({ _id: firm }, { $set: { status: "active" } });
    expect(await memberCtx(firm, owner)).toMatchObject({ orgId: firm, role: "owner" });
  });
});

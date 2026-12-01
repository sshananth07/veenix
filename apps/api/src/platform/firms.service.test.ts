import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { runWithCtx, setUser } from "../common/context";
import { audit, AuditModel } from "../audit/audit";
import { JobModel } from "../jobs/job.model";
import { LeadModel } from "../leads/lead.model";
import { InvitationModel } from "../orgs/invitation.model";
import { MembershipModel } from "../orgs/membership.model";
import { OrgModel } from "../orgs/org.model";
import { OrgsService } from "../orgs/orgs.service";
import { VendorModel } from "../vendors/vendor.model";
import { asOrg, newId } from "../../test/ctx";
import { FirmsService } from "./firms.service";

const operator = { id: newId(), email: "op@veenix.my", name: "Op", platformRole: "superadmin" as const };
const asOperator = <T>(fn: () => Promise<T>) => runWithCtx(undefined as never, async () => { setUser(operator); return fn(); });
const asUser = <T>(user: { id: Types.ObjectId; email: string }, fn: () => Promise<T>) =>
  runWithCtx(undefined as never, async () => { setUser({ ...user, name: "", platformRole: null }); return fn(); });
const firms = new FirmsService();
const orgs = new OrgsService();
const row = async (id: string) => (await asOperator(() => firms.list())).find((f) => f.id === id)!;

describe("FirmsService", () => {
  it("onboards a firm with an owner invitation and no membership for the operator", async () => {
    const { orgId, link } = await asOperator(() => firms.onboard({ companyName: "Seri Reka Sdn Bhd", ownerEmail: "boss@serireka.my" }));
    const org = await OrgModel.findById(orgId).lean();
    expect(org).toMatchObject({ companyName: "Seri Reka Sdn Bhd", status: "active" });
    expect(org!.createdBy.equals(operator.id)).toBe(true);
    expect(await MembershipModel.countDocuments({ orgId })).toBe(0);
    expect(await InvitationModel.findOne({ orgId }).lean()).toMatchObject({ email: "boss@serireka.my", role: "owner" });
    expect(await JobModel.exists({ type: "mail.send", "payload.to": "boss@serireka.my" })).toBeTruthy();
    expect(await asOrg(new Types.ObjectId(orgId), () => AuditModel.exists({ action: "member.invited" }))).toBeTruthy();

    expect(await row(orgId)).toMatchObject({ state: "invited", members: 0, ownerInvite: "boss@serireka.my", lastActivityAt: expect.any(Date) });

    // The owner accepts: the firm is active with one member, and the operator still isn't in it.
    const boss = { id: newId(), email: "boss@serireka.my" };
    await asUser(boss, () => orgs.acceptInvitation(link!.split("/").pop()!));
    expect(await row(orgId)).toMatchObject({ state: "active", members: 1, ownerInvite: null });
    expect(await MembershipModel.exists({ orgId, userId: operator.id })).toBeNull();
  });

  it("derives setup progress from the firm's own data", async () => {
    const { orgId } = await asOperator(() => firms.onboard({ companyName: "Progress Reno", ownerEmail: "p@x.my" }));
    const id = new Types.ObjectId(orgId);
    expect((await row(orgId)).setup).toEqual({ companyDetails: false, sstRate: false, vendor: false, lead: false, quotationSent: false });

    await OrgModel.updateOne({ _id: id }, { $set: { companyAddress: "1 Jalan Reka", companyPhone: "0312345678" } });
    await asOrg(id, () => audit("org.tax_changed", "organization", id, { sstBps: 600 }));
    await asOrg(id, () => VendorModel.create([{ name: "Tile Supplier" }]));
    await asOrg(id, () => LeadModel.create([{ code: "L-2026-0001", name: "Puan Siti", phone: "0123456789" }]));
    expect((await row(orgId)).setup).toEqual({ companyDetails: true, sstRate: true, vendor: true, lead: true, quotationSent: false });
  });

  it("resends the owner invite, revoking the old one, until the owner joins", async () => {
    const { orgId } = await asOperator(() => firms.onboard({ companyName: "Resend Reno", ownerEmail: "r@x.my" }));
    const first = await InvitationModel.findOne({ orgId }).lean();
    await asOperator(() => firms.resendOwnerInvite(new Types.ObjectId(orgId)));
    expect((await InvitationModel.findById(first!._id).lean())!.revokedAt).toBeInstanceOf(Date);
    expect(await InvitationModel.countDocuments({ orgId, revokedAt: null, acceptedAt: null })).toBe(1);

    await MembershipModel.create({ orgId, userId: newId(), role: "owner" });
    await expect(asOperator(() => firms.resendOwnerInvite(new Types.ObjectId(orgId)))).rejects.toThrow("The owner has already joined");
  });

  it("suspends and reactivates; a deleting firm can't be suspended", async () => {
    const { orgId } = await asOperator(() => firms.onboard({ companyName: "Pause Reno", ownerEmail: "s@x.my" }));
    const id = new Types.ObjectId(orgId);
    await expect(asOperator(() => firms.reactivate(id))).rejects.toThrow("Only a suspended firm can be reactivated");
    await asOperator(() => firms.suspend(id));
    expect((await row(orgId)).state).toBe("suspended");
    await asOperator(() => firms.reactivate(id));
    expect((await row(orgId)).state).toBe("invited");

    await OrgModel.updateOne({ _id: id }, { $set: { status: "deleting" } });
    expect((await row(orgId)).state).toBe("deleting");
    await expect(asOperator(() => firms.suspend(id))).rejects.toThrow("This firm is being deleted");
  });
});

import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import mongoose, { Types } from "mongoose";
import "../models";
import { runWithCtx, setUser } from "../common/context";
import { redis } from "../common/redis";
import { AnnouncementModel } from "../announcements/announcement.model";
import { CounterModel, nextCode } from "../counters/counters";
import { JobModel } from "../jobs/job.model";
import { runDue } from "../jobs/jobs";
import { LeadModel } from "../leads/lead.model";
import { InvitationModel } from "../orgs/invitation.model";
import { MembershipModel } from "../orgs/membership.model";
import { OrgModel } from "../orgs/org.model";
import { getObject, listKeys, putObject } from "../storage/storage";
import { TicketModel } from "../tickets/ticket.model";
import { UserModel } from "../users/user.model";
import { VendorModel } from "../vendors/vendor.model";
import { WhatsAppEventModel } from "../whatsapp/event.model";
import { WhatsAppLinkModel } from "../whatsapp/link.model";
import { PlatformAuditModel } from "./platform-audit.model";
import { asOrg, newId } from "../../test/ctx";
import { FirmsService } from "./firms.service";
import { exportStatus, firmData, KEPT, purgeDueFirms, purgeFirm, startExport } from "./firm-data";

const operator = { id: newId(), email: "op@veenix.my", name: "Op", platformRole: "superadmin" as const };
const asOperator = <T>(fn: () => Promise<T>) => runWithCtx(undefined as never, async () => { setUser(operator); return fn(); });
const firms = new FirmsService();
const ORG_PATH = /^(org|activeOrg)Id$/;

/** Puts a record in every place the inventory names, for one firm. */
async function fill(orgId: Types.ObjectId, tag: string) {
  const user = newId();
  await OrgModel.create({ _id: orgId, companyName: `${tag} Reno`, createdBy: operator.id });
  await UserModel.create({ _id: user, authSubject: `s-${tag}`, email: `${tag}@x.my`, avatarKey: `orgs/${orgId}/avatars/me.png` });
  await MembershipModel.create({ orgId, userId: user, role: "owner" });
  await InvitationModel.create({ orgId, email: `inv-${tag}@x.my`, role: "sales", tokenHash: `h-${tag}`, invitedBy: user, expiresAt: new Date(Date.now() + 86_400_000) });
  await JobModel.create({ orgId, type: "mail.send", status: "failed", payload: { to: `${tag}@x.my` } });
  await WhatsAppEventModel.create({ orgId, messageId: `wamid-${tag}`, phone: "60120000000", payload: { text: "hi" } });
  await WhatsAppLinkModel.create({ phone: `6012${tag.length}${Date.now() % 100000}`, userId: user, activeOrgId: orgId, verifiedAt: new Date() });
  await AnnouncementModel.create({ text: `${tag} only`, orgId, createdBy: operator.id });
  await asOrg(orgId, async () => {
    await VendorModel.create([{ name: `${tag} Tiles` }]);
    await LeadModel.create([{ code: await nextCode("L"), name: `${tag} Lead`, phone: "012", source: "Referral" }]);
    await TicketModel.create([{ number: await nextCode("TKT"), raisedBy: user, source: "app", messages: [{ side: "firm", authorId: user, body: "help" }] }]);
  });
  await putObject(`orgs/${orgId}/files/plan.pdf`, Buffer.from(`${tag} plan`), "application/pdf");
  await redis.set(`llm:spend:${orgId}:m:2026-12`, 5);
  await redis.set(`outage:${orgId}:ai`, "x");
  return user;
}

describe("firmData inventory", () => {
  it("covers every schema with an org field: tenant, listed, or knowingly kept", () => {
    const { tenant, nonTenant } = firmData();
    const covered = new Set([...tenant.map((m) => m.modelName), ...nonTenant.map((n) => n.model.modelName), ...KEPT]);
    const missing = mongoose.modelNames().filter((name) => {
      const paths = Object.keys(mongoose.model(name).schema.paths);
      return (paths.some((p) => ORG_PATH.test(p)) || name === "Counter") && !covered.has(name);
    });
    expect(missing).toEqual([]);
    expect(tenant.map((m) => m.modelName)).toEqual(expect.arrayContaining(["Lead", "Vendor", "Ticket", "AiUsage"]));
  });
});

describe("export, deletion and purge", () => {
  const a = newId(), b = newId();

  it("exports only the firm's records and files", async () => {
    await fill(a, "alpha");
    await fill(b, "beta");
    await asOperator(() => startExport(a));
    await runDue();
    const status = await asOperator(() => exportStatus(a));
    expect(status).toMatchObject({ state: "ready", files: [expect.objectContaining({ name: "files/plan.pdf" })] });
    const prefix = status.prefix!;
    const records = JSON.parse(gunzipSync(await getObject(`${prefix}/records.json.gz`)).toString("utf8"));
    expect(records.org).toMatchObject({ companyName: "alpha Reno" });
    expect(records.collections.vendors.map((v: { name: string }) => v.name)).toEqual(["alpha Tiles"]);
    expect(records.collections.leads).toHaveLength(1);
    expect(records.collections.memberships).toHaveLength(1);
    expect(records.collections.counters.every((c: { _id: string }) => c._id.startsWith(`${a}:`))).toBe(true);
    expect(JSON.stringify(records)).not.toContain("beta");
    expect((await getObject(`${prefix}/files/plan.pdf`)).toString()).toBe("alpha plan");
  });

  it("marking blocks the firm for 30 days, undo restores it unchanged", async () => {
    await asOperator(() => firms.markForDeletion(a));
    const org = await OrgModel.findById(a).lean();
    expect(org).toMatchObject({ status: "deleting" });
    expect(org!.deleteRequestedBy!.equals(operator.id)).toBe(true);
    expect(Math.round((org!.deleteAt!.getTime() - Date.now()) / 86_400_000)).toBe(30);
    await expect(asOperator(() => firms.markForDeletion(a))).rejects.toThrow("already being deleted");
    await expect(asOperator(() => startExport(a))).rejects.toThrow("being deleted");
    await asOperator(() => firms.restore(a));
    expect(await OrgModel.findById(a).lean()).toMatchObject({ status: "active", deleteAt: null });
    expect(await asOrg(a, () => VendorModel.countDocuments())).toBe(1);
    await expect(asOperator(() => firms.restore(a))).rejects.toThrow("isn't being deleted");
  });

  it("the cron purges only firms past their date, everywhere, and leaves the others alone", async () => {
    await asOperator(() => firms.markForDeletion(a));
    await purgeDueFirms();
    expect(await OrgModel.exists({ _id: a })).toBeTruthy(); // not due yet

    await OrgModel.updateOne({ _id: a }, { $set: { deleteAt: new Date(Date.now() - 1000) } });
    await purgeDueFirms();

    expect(await OrgModel.exists({ _id: a })).toBeNull();
    for (const name of mongoose.modelNames()) {
      if (KEPT.includes(name)) continue;
      const coll = mongoose.model(name).collection;
      expect(await coll.countDocuments({ orgId: a }), name).toBe(0);
    }
    expect(await CounterModel.countDocuments({ _id: { $regex: `^${a}:` } })).toBe(0);
    expect(await AnnouncementModel.countDocuments({ orgId: a })).toBe(0);
    expect(await WhatsAppLinkModel.countDocuments({ activeOrgId: a })).toBe(0);
    expect(await WhatsAppLinkModel.countDocuments({ activeOrgId: null })).toBeGreaterThan(0);
    expect(await UserModel.countDocuments({ avatarKey: { $regex: `^orgs/${a}/` } })).toBe(0);
    expect(await UserModel.countDocuments({ email: "alpha@x.my" })).toBe(1); // accounts are kept
    expect(await listKeys(`orgs/${a}/`)).toEqual([]);
    expect(await listKeys(`platform/exports/${a}/`)).toEqual([]);
    expect(await redis.get(`llm:spend:${a}:m:2026-12`)).toBeNull();
    expect(await redis.get(`outage:${a}:ai`)).toBeNull();
    expect(await PlatformAuditModel.findOne({ orgId: a, method: "PURGE" }).lean()).toMatchObject({ actorId: operator.id });

    // Firm B is untouched.
    expect(await OrgModel.exists({ _id: b })).toBeTruthy();
    expect(await asOrg(b, () => VendorModel.countDocuments())).toBe(1);
    expect(await listKeys(`orgs/${b}/`)).toHaveLength(1);
    expect(await redis.get(`llm:spend:${b}:m:2026-12`)).toBe("5");
    await purgeFirm(b); // tidy up the shared Valkey and storage
  });
});

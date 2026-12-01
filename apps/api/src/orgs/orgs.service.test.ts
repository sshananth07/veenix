import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { OrgsService } from "./orgs.service";
import { MembershipModel } from "./membership.model";
import { OrgModel } from "./org.model";
import { runWithCtx, setUser } from "../common/context";
import { asOrg, newId } from "../../test/ctx";
import { ensureBucket, getObject, newKey, putObject, rememberUpload } from "../storage/storage";
import { UserModel } from "../users/user.model";
import { env } from "../config/env";

const svc = new OrgsService();
const asUser = <T>(user: { id: ReturnType<typeof newId>; email: string }, fn: () => Promise<T>) =>
  runWithCtx(undefined as never, async () => { setUser({ ...user, name: "", platformRole: null }); return fn(); });

describe("OrgsService", () => {
  const owner = { id: newId(), email: "owner@x.my" };
  const admin = { id: newId(), email: "admin@x.my" };

  it("/me lists suspended and deleting firms apart from the ones the user can open", async () => {
    const user = { id: newId(), email: "two@x.my" };
    const [open, paused, closing] = await OrgModel.create([
      { companyName: "Open Sdn Bhd", createdBy: user.id },
      { companyName: "Paused Sdn Bhd", createdBy: user.id, status: "suspended" },
      { companyName: "Closing Sdn Bhd", createdBy: user.id, status: "deleting" },
    ]);
    await MembershipModel.create([open, paused, closing].map((o) => ({ orgId: o._id, userId: user.id, role: "owner" })));
    const me = await asUser(user, () => svc.me());
    expect(me.memberships.map((m) => m.companyName)).toEqual(["Open Sdn Bhd"]);
    expect(me.inactiveOrgs.map((o) => o.companyName).sort()).toEqual(["Closing Sdn Bhd", "Paused Sdn Bhd"]);
  });

  it("invite-only: nobody creates a firm in the app, the superadmin included", async () => {
    const mode = env.SIGNUP_MODE;
    env.SIGNUP_MODE = "invite_only";
    try {
      await expect(runWithCtx(undefined as never, async () => {
        setUser({ id: newId(), email: "op@x.my", name: "", platformRole: "superadmin" });
        return svc.create({ companyName: "Not Here" });
      })).rejects.toThrow("New organizations are created by the platform administrator");
    } finally {
      env.SIGNUP_MODE = mode;
    }
  });

  it("an invitation to a suspended firm can't be accepted", async () => {
    const owner2 = { id: newId(), email: "own2@x.my" };
    const orgId = new Types.ObjectId((await asUser(owner2, () => svc.create({ companyName: "Paused Inv" }))).orgId);
    const { link } = await asUser(owner2, () => asOrg(orgId, () => svc.invite({ email: "late@x.my", role: "admin" }), { userId: owner2.id, role: "owner" }));
    await OrgModel.updateOne({ _id: orgId }, { $set: { status: "suspended" } });
    const late = { id: newId(), email: "late@x.my" };
    await expect(asUser(late, () => svc.acceptInvitation(link!.split("/").pop()!))).rejects.toMatchObject({ code: "ORG_INACTIVE" });
    expect(await MembershipModel.exists({ orgId, userId: late.id })).toBeNull();
  });

  it("makes the creator the owner", async () => {
    const { orgId } = await asUser(owner, () => svc.create({ companyName: "Wawasan Interior" }));
    const m = await MembershipModel.findOne({ orgId, userId: owner.id }).lean();
    expect(m!.role).toBe("owner");
  });

  it("enforces invitation email and owner rules", async () => {
    const orgId = new Types.ObjectId((await asUser(owner, () => svc.create({ companyName: "Org 2" }))).orgId);
    const { link } = await asUser(owner, () => asOrg(orgId, () => svc.invite({ email: "admin@x.my", role: "admin" }), { userId: owner.id, role: "owner" }));
    const token = link!.split("/").pop()!;

    await expect(asUser({ id: newId(), email: "someone@else.my" }, () => svc.acceptInvitation(token))).rejects.toThrow("This invitation was sent to another email address");
    await asUser(admin, () => svc.acceptInvitation(token));

    const adminMembership = await MembershipModel.findOne({ orgId, userId: admin.id }).lean();
    const ownerMembership = await MembershipModel.findOne({ orgId, userId: owner.id }).lean();
    const asAdmin = <T>(fn: () => Promise<T>) => asUser(admin, () => asOrg(orgId, fn, { userId: admin.id, role: "admin" }));

    await expect(asAdmin(() => svc.changeRole(adminMembership!._id, "owner"))).rejects.toThrow("Only an owner can grant or remove the owner role");
    await expect(asUser(owner, () => asOrg(orgId, () => svc.changeRole(ownerMembership!._id, "admin"), { userId: owner.id, role: "owner" }))).rejects.toThrow("You can't change your own role");
    await expect(asAdmin(() => svc.remove(ownerMembership!._id))).rejects.toThrow("Only an owner can grant or remove the owner role");
  });

  it("sets, replaces and removes the profile photo, deleting the old file", async () => {
    await ensureBucket();
    const me = { id: newId(), email: "photo@x.my" };
    await UserModel.create([{ _id: me.id, authSubject: "auth|photo", email: me.email }]);
    const orgId = newId(), other = newId();
    const inOrg = <T>(fn: () => Promise<T>, o = orgId) => asUser(me, () => asOrg(o, fn, { userId: me.id }));
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const upload = (o = orgId) => inOrg(async () => {
      const key = newKey("avatars", ".png");
      await rememberUpload(key);
      await putObject(key, png, "image/png");
      return { key, name: "me.png" };
    }, o);

    const first = await upload();
    expect((await inOrg(() => svc.setAvatar(first))).user.avatarUrl).toContain(first.key);
    const second = await upload();
    await inOrg(() => svc.setAvatar(second));
    await expect(getObject(first.key)).rejects.toThrow(); // the replaced photo is gone

    // Another org's upload can't be claimed from this org.
    const foreign = await upload(other);
    await expect(inOrg(() => svc.setAvatar(foreign))).rejects.toThrow("PNG, JPG or WEBP");

    expect((await inOrg(() => svc.setAvatar(null))).user.avatarUrl).toBeNull();
    await expect(getObject(second.key)).rejects.toThrow();
  });
});

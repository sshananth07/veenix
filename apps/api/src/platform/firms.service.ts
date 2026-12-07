import { Injectable } from "@nestjs/common";
import { Types } from "mongoose";
import type { OnboardFirmInput, PlatformFirmDto } from "@veenix/shared";
import { AuditModel } from "../audit/audit";
import { currentUser } from "../common/context";
import { notFound, rule } from "../common/errors";
import { tx } from "../common/tx";
import { LeadModel } from "../leads/lead.model";
import { InvitationModel } from "../orgs/invitation.model";
import { MembershipModel } from "../orgs/membership.model";
import { OrgModel, type Org } from "../orgs/org.model";
import { createInvitation } from "../orgs/orgs.service";
import { QuotationModel } from "../quotations/quotation.model";
import { VendorModel } from "../vendors/vendor.model";
import { deleteAtFrom } from "./firm-data";
import { asPlatform } from "./platform-ctx";

const pendingOwnerInvite = (orgId: Types.ObjectId) => ({ orgId, role: "owner", acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } });

@Injectable()
export class FirmsService {
  /** Creates the firm and invites its owner. The operator never becomes a member. */
  async onboard(input: OnboardFirmInput) {
    const orgId = new Types.ObjectId();
    // One transaction: a firm never exists without its owner invitation.
    const { link } = await asPlatform(orgId, () => tx(async () => {
      await OrgModel.create([{ _id: orgId, companyName: input.companyName, createdBy: currentUser().id }]);
      return createInvitation(input.ownerEmail, "owner");
    }));
    return { orgId: String(orgId), link };
  }

  // ponytail: one pass per firm (AD-2), fine up to ~50 firms; aggregate per collection if the list grows.
  async list(): Promise<PlatformFirmDto[]> {
    const orgs = await OrgModel.find().sort({ createdAt: -1 }).lean();
    return Promise.all(orgs.map((o) => this.row(o as Org)));
  }

  private async row(o: Org): Promise<PlatformFirmDto> {
    const [members, invite, facts] = await Promise.all([
      MembershipModel.countDocuments({ orgId: o._id, status: "active" }),
      InvitationModel.findOne(pendingOwnerInvite(o._id)).sort({ createdAt: -1 }).lean(),
      asPlatform(o._id, () => Promise.all([
        AuditModel.findOne().sort({ createdAt: -1 }).select("createdAt").lean(),
        AuditModel.exists({ action: "org.tax_changed" }),
        VendorModel.exists({}),
        LeadModel.exists({}),
        QuotationModel.exists({ status: { $ne: "DRAFT" } }),
      ])),
    ]);
    const [last, tax, vendor, lead, sent] = facts;
    const state = o.status === "active" ? (members > 0 ? "active" : "invited") : (o.status as "suspended" | "deleting");
    return {
      id: String(o._id), companyName: o.companyName, state, members, createdAt: (o as { createdAt: Date }).createdAt,
      lastActivityAt: last?.createdAt ?? null, ownerInvite: members > 0 ? null : (invite?.email ?? null), deleteAt: o.deleteAt ?? null,
      setup: { companyDetails: !!(o.companyAddress && o.companyPhone), sstRate: !!tax, vendor: !!vendor, lead: !!lead, quotationSent: !!sent },
    };
  }

  async resendOwnerInvite(orgId: Types.ObjectId) {
    await this.find(orgId);
    if (await MembershipModel.exists({ orgId, status: "active" })) throw rule("The owner has already joined");
    const old = await InvitationModel.findOne({ orgId, role: "owner" }).sort({ createdAt: -1 }).lean();
    if (!old) throw notFound("Owner invitation");
    await InvitationModel.updateMany({ orgId, role: "owner", acceptedAt: null, revokedAt: null }, { $set: { revokedAt: new Date() } });
    return asPlatform(orgId, () => createInvitation(old.email, "owner"));
  }

  async suspend(orgId: Types.ObjectId) {
    const o = await this.find(orgId);
    if (o.status === "deleting") throw rule("This firm is being deleted");
    await OrgModel.updateOne({ _id: orgId }, { $set: { status: "suspended" } });
  }

  async reactivate(orgId: Types.ObjectId) {
    const o = await this.find(orgId);
    if (o.status !== "suspended") throw rule("Only a suspended firm can be reactivated");
    await OrgModel.updateOne({ _id: orgId }, { $set: { status: "active" } });
  }

  /** Locks the firm out now (memberCtx treats deleting like suspended); the daily cron purges it after 30 days. */
  async markForDeletion(orgId: Types.ObjectId) {
    const o = await this.find(orgId);
    if (o.status === "deleting") throw rule("This firm is already being deleted");
    await OrgModel.updateOne({ _id: orgId }, { $set: { status: "deleting", deleteAt: deleteAtFrom(), deleteRequestedBy: currentUser().id } });
  }

  /** Undo, any time before the purge: nothing was removed, so the firm comes back unchanged. */
  async restore(orgId: Types.ObjectId) {
    const o = await this.find(orgId);
    if (o.status !== "deleting") throw rule("This firm isn't being deleted");
    await OrgModel.updateOne({ _id: orgId }, { $set: { status: "active", deleteAt: null, deleteRequestedBy: null } });
  }

  private async find(orgId: Types.ObjectId) {
    const o = await OrgModel.findById(orgId).lean();
    if (!o) throw notFound("Firm");
    return o;
  }
}

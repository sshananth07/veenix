import { Controller, Get, Post } from "@nestjs/common";
import { Types } from "mongoose";
import { announcementInput, type AnnouncementInput, type PlatformAnnouncementDto } from "@veenix/shared";
import { AnnouncementModel } from "../announcements/announcement.model";
import { currentUser } from "../common/context";
import { Platform } from "../common/decorators";
import { notFound, rule } from "../common/errors";
import { OidParam } from "../common/oid";
import { ZBody } from "../common/zod";
import { OrgModel } from "../orgs/org.model";

const RECENTLY_CLEARED = 20;

@Controller("platform/announcements")
export class PlatformAnnouncementsController {
  @Platform() @Get() async list(): Promise<PlatformAnnouncementDto[]> {
    const [active, cleared] = await Promise.all([
      AnnouncementModel.find({ clearedAt: null }).sort({ createdAt: -1, _id: -1 }).lean(),
      AnnouncementModel.find({ clearedAt: { $ne: null } }).sort({ clearedAt: -1 }).limit(RECENTLY_CLEARED).lean(),
    ]);
    const rows = [...active, ...cleared];
    const orgs = await OrgModel.find({ _id: { $in: rows.flatMap((r) => (r.orgId ? [r.orgId] : [])) } }).select("companyName").lean();
    const name = new Map(orgs.map((o) => [String(o._id), o.companyName]));
    return rows.map((r) => ({
      id: String(r._id), text: r.text, orgId: r.orgId ? String(r.orgId) : null, companyName: r.orgId ? (name.get(String(r.orgId)) ?? "A deleted firm") : null,
      createdAt: (r as { createdAt: Date }).createdAt, clearedAt: r.clearedAt ?? null,
    }));
  }

  // orgId travels in the body, so platform_audit records the firm a one-firm announcement went to.
  @Platform() @Post() async post(@ZBody(announcementInput) b: AnnouncementInput) {
    if (b.orgId && !(await OrgModel.exists({ _id: b.orgId }))) throw notFound("Firm");
    const [a] = await AnnouncementModel.create([{ text: b.text, orgId: b.orgId ? new Types.ObjectId(b.orgId) : null, createdBy: currentUser().id }]);
    return { id: String(a._id) };
  }

  @Platform() @Post(":id/clear") async clear(@OidParam("id") id: Types.ObjectId) {
    const r = await AnnouncementModel.updateOne({ _id: id, clearedAt: null }, { $set: { clearedAt: new Date() } });
    if (r.modifiedCount) return;
    if (!(await AnnouncementModel.exists({ _id: id }))) throw notFound("Announcement");
    throw rule("This announcement is already cleared");
  }
}

import { Controller, Get } from "@nestjs/common";
import type { AnnouncementDto } from "@veenix/shared";
import { ctx } from "../common/context";
import { Can } from "../common/decorators";
import { AnnouncementModel } from "./announcement.model";

@Controller("announcements")
export class AnnouncementsController {
  /** The firm's own uncleared announcements plus the ones for every firm. Not tenant-scoped, so the filter is explicit. */
  @Can() @Get() async list(): Promise<AnnouncementDto[]> {
    const rows = await AnnouncementModel.find({ clearedAt: null, orgId: { $in: [ctx().orgId, null] } }).sort({ createdAt: -1, _id: -1 }).lean();
    return rows.map((r) => ({ id: String(r._id), text: r.text, createdAt: (r as { createdAt: Date }).createdAt }));
  }
}

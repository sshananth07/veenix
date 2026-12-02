import { Controller, Delete, Post } from "@nestjs/common";
import { Types } from "mongoose";
import { VIEW_AS_SECONDS, viewAsKey } from "../auth/view-as";
import { currentUser } from "../common/context";
import { Platform } from "../common/decorators";
import { notFound, rule } from "../common/errors";
import { OidParam } from "../common/oid";
import { redis } from "../common/redis";
import { OrgModel } from "../orgs/org.model";

/** Starting and ending a session carry :orgId, so platform_audit records who looked at which firm, and when (CAP-12). */
@Controller("platform/firms/:orgId/view-as")
export class PlatformViewAsController {
  @Platform() @Post() async start(@OidParam("orgId") orgId: Types.ObjectId) {
    const org = await OrgModel.findById(orgId).select("status").lean();
    if (!org) throw notFound("Firm");
    if (org.status === "deleting") throw rule("This firm is being deleted");
    // One key per operator: a new session replaces the old one.
    await redis.set(viewAsKey(currentUser().id), String(orgId), "EX", VIEW_AS_SECONDS);
  }

  @Platform() @Delete() async end() {
    await redis.del(viewAsKey(currentUser().id));
  }
}

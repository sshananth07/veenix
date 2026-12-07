import { Controller, Get, Post } from "@nestjs/common";
import { Types } from "mongoose";
import type { FailedJobDto } from "@veenix/shared";
import { Platform } from "../common/decorators";
import { notFound, rule } from "../common/errors";
import { OidParam } from "../common/oid";
import { JobModel } from "../jobs/job.model";
import { retryFailed } from "../jobs/jobs";
import { OrgModel } from "../orgs/org.model";

// ponytail: newest 200 failed jobs; failed jobs don't expire, so page or prune them if this ever fills up.
const LIMIT = 200;

@Controller("platform")
export class PlatformJobsController {
  /** jobs isn't tenant-scoped, so one query covers every firm (AD-2). Payloads stay out: they can hold client details. */
  @Platform() @Get("jobs") async failed(): Promise<FailedJobDto[]> {
    const jobs = await JobModel.find({ status: "failed" }).sort({ updatedAt: -1 }).limit(LIMIT).select("orgId type attempts lastError updatedAt").lean();
    const orgs = await OrgModel.find({ _id: { $in: [...new Set(jobs.map((j) => String(j.orgId)))] } }).select("companyName").lean();
    const name = new Map(orgs.map((o) => [String(o._id), o.companyName]));
    return jobs.map((j) => ({
      id: String(j._id), orgId: String(j.orgId), companyName: name.get(String(j.orgId)) ?? "A deleted firm",
      type: j.type, attempts: j.attempts, lastError: j.lastError ?? null, failedAt: (j as { updatedAt: Date }).updatedAt,
    }));
  }

  @Platform() @Post("firms/:orgId/jobs/:id/retry") async retry(@OidParam("orgId") orgId: Types.ObjectId, @OidParam("id") id: Types.ObjectId) {
    const r = await retryFailed(id, orgId);
    if (r === "not_found") throw notFound("Job");
    if (r === "not_failed") throw rule("Only a failed job can be retried");
  }
}

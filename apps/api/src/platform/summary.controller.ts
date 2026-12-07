import { Controller, Get } from "@nestjs/common";
import type { PlatformSummaryDto } from "@veenix/shared";
import { Platform } from "../common/decorators";
import { JobModel } from "../jobs/job.model";
import { checkServices } from "../ops/health";
import { OrgModel } from "../orgs/org.model";
import { TicketModel } from "../tickets/ticket.model";
import { asPlatform } from "./platform-ctx";
import { pct, UsageService } from "./usage.service";

/** Counts only, for the operator sidebar. The layout calls this alone so a page view doesn't fan out to every list (AD-3). */
@Controller("platform")
export class PlatformSummaryController {
  constructor(private readonly usage: UsageService) {}

  @Platform() @Get("summary") async summary(): Promise<PlatformSummaryDto> {
    const orgs = await OrgModel.find().select("_id").lean();
    const [tickets, failedJobs, usage, services] = await Promise.all([
      Promise.all(orgs.map((o) => asPlatform(o._id, () => TicketModel.countDocuments({ status: "open" })))),
      JobModel.countDocuments({ status: "failed" }),
      this.usage.report(),
      checkServices(),
    ]);
    const down = services.filter((s) => !s.up);
    return {
      firms: orgs.length,
      openTickets: tickets.reduce((a, b) => a + b, 0),
      failedJobs,
      budgetPct: usage.budgetPct,
      projectedPct: usage.budgetMicros ? pct(usage.projectedMicros, usage.budgetMicros) : null,
      servicesDown: { required: down.filter((s) => s.required).length, optional: down.filter((s) => !s.required).length },
    };
  }
}

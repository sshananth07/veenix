import { Controller, Get, Post } from "@nestjs/common";
import { Types } from "mongoose";
import { platformReplyInput, type PlatformReplyInput, type PlatformTicketDto, type PlatformTicketSummaryDto } from "@veenix/shared";
import { Platform } from "../common/decorators";
import { notFound } from "../common/errors";
import { OidParam } from "../common/oid";
import { ZBody } from "../common/zod";
import { OrgModel } from "../orgs/org.model";
import { TicketsService } from "../tickets/tickets.service";
import { asPlatform } from "./platform-ctx";

// Open tickets wait on the operator, so they lead; within each group, the latest activity first.
const byUrgency = (x: PlatformTicketSummaryDto, y: PlatformTicketSummaryDto) =>
  Number(y.status === "open") - Number(x.status === "open") || +new Date(y.lastMessageAt) - +new Date(x.lastMessageAt);

@Controller("platform")
export class PlatformTicketsController {
  constructor(private readonly tickets: TicketsService) {}

  // ponytail: one read per firm (AD-2), fine up to ~50 firms.
  @Platform() @Get("tickets") async inbox(): Promise<PlatformTicketSummaryDto[]> {
    const orgs = await OrgModel.find().select("companyName").lean();
    const perFirm = await Promise.all(orgs.map(async (o) =>
      (await asPlatform(o._id, () => this.tickets.list())).map((t) => ({ ...t, orgId: String(o._id), companyName: o.companyName }))));
    return perFirm.flat().sort(byUrgency);
  }

  @Platform() @Get("firms/:orgId/tickets/:id")
  async get(@OidParam("orgId") orgId: Types.ObjectId, @OidParam("id") id: Types.ObjectId): Promise<PlatformTicketDto> {
    const org = await OrgModel.findById(orgId).select("companyName").lean();
    if (!org) throw notFound("Firm");
    return { ...(await asPlatform(orgId, () => this.tickets.get(id))), orgId: String(orgId), companyName: org.companyName };
  }

  @Platform() @Post("firms/:orgId/tickets/:id/messages")
  reply(@OidParam("orgId") orgId: Types.ObjectId, @OidParam("id") id: Types.ObjectId, @ZBody(platformReplyInput) body: PlatformReplyInput) {
    return asPlatform(orgId, () => this.tickets.platformReply(id, body));
  }
}

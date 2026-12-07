import { Controller, Get, Post } from "@nestjs/common";
import { Types } from "mongoose";
import {
  platformReplyInput, presignInput, ticketNoteInput, ticketPropertiesInput,
  type OperatorDto, type PlatformReplyInput, type PlatformTicketDto, type PlatformTicketSummaryDto, type PresignInput,
  type TicketNoteInput, type TicketPropertiesInput, type TicketTranscriptDto,
} from "@veenix/shared";
import { Platform } from "../common/decorators";
import { notFound } from "../common/errors";
import { OidParam } from "../common/oid";
import { ZBody } from "../common/zod";
import { AssistantMessageModel } from "../assistant/models";
import { OrgModel } from "../orgs/org.model";
import { presignUpload } from "../storage/storage";
import { TicketsService } from "../tickets/tickets.service";
import { UserModel } from "../users/user.model";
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
    return { ...(await asPlatform(orgId, () => this.tickets.getForPlatform(id))), orgId: String(orgId), companyName: org.companyName };
  }

  @Platform() @Post("firms/:orgId/tickets/:id/messages")
  reply(@OidParam("orgId") orgId: Types.ObjectId, @OidParam("id") id: Types.ObjectId, @ZBody(platformReplyInput) body: PlatformReplyInput) {
    return asPlatform(orgId, () => this.tickets.platformReply(id, body));
  }

  @Platform() @Post("firms/:orgId/tickets/:id/notes")
  note(@OidParam("orgId") orgId: Types.ObjectId, @OidParam("id") id: Types.ObjectId, @ZBody(ticketNoteInput) body: TicketNoteInput) {
    return asPlatform(orgId, () => this.tickets.addNote(id, body));
  }

  @Platform() @Post("firms/:orgId/tickets/:id/properties")
  setProperties(@OidParam("orgId") orgId: Types.ObjectId, @OidParam("id") id: Types.ObjectId, @ZBody(ticketPropertiesInput) body: TicketPropertiesInput) {
    return asPlatform(orgId, () => this.tickets.setProperties(id, body));
  }

  /** The operators a ticket can be assigned to. */
  @Platform() @Get("operators") async operators(): Promise<OperatorDto[]> {
    return (await UserModel.find({ platformRole: "superadmin" }).select("name email").sort({ name: 1 }).lean()).map((u) => ({ id: String(u._id), name: u.name || u.email }));
  }

  /** What the person and VeenBot said in the chat this ticket came from. Text only, the latest 200 messages. */
  @Platform() @Get("firms/:orgId/tickets/:id/transcript")
  transcript(@OidParam("orgId") orgId: Types.ObjectId, @OidParam("id") id: Types.ObjectId): Promise<TicketTranscriptDto> {
    return asPlatform(orgId, async () => {
      const { conversationId } = await this.tickets.getForPlatform(id);
      if (!conversationId) return { messages: [] };
      const rows = await AssistantMessageModel.find({ conversationId, role: { $in: ["user", "assistant"] }, text: { $ne: "" } }).sort({ _id: -1 }).limit(200).lean();
      return { messages: rows.reverse().map((m) => ({ role: m.role as "user" | "assistant", text: m.text, at: m.createdAt })) };
    });
  }

  /** The operator attaches files in a firm they are not a member of: presign inside the firm, as the operator. */
  @Platform() @Post("firms/:orgId/uploads")
  presign(@OidParam("orgId") orgId: Types.ObjectId, @ZBody(presignInput) body: PresignInput) {
    return asPlatform(orgId, async () => presignUpload(body));
  }
}

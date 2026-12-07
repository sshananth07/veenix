import { Controller, Get, Post } from "@nestjs/common";
import { Types } from "mongoose";
import { raiseTicketInput, ticketReplyInput, type RaiseTicketInput, type TicketReplyInput } from "@veenix/shared";
import { Can } from "../common/decorators";
import { OidParam } from "../common/oid";
import { ZBody } from "../common/zod";
import { TicketsService } from "./tickets.service";

@Controller("tickets")
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Can("ticket:raise") @Get() list() { return this.tickets.list(); }
  @Can("ticket:raise") @Post() raise(@ZBody(raiseTicketInput) body: RaiseTicketInput) {
    return this.tickets.create({ ...body, source: "app", conversationId: null });
  }
  @Can("ticket:raise") @Get(":id") get(@OidParam("id") id: Types.ObjectId) { return this.tickets.get(id); }
  @Can("ticket:raise") @Post(":id/messages") reply(@OidParam("id") id: Types.ObjectId, @ZBody(ticketReplyInput) body: TicketReplyInput) {
    return this.tickets.reply(id, body.body, body.attachments);
  }
  @Can("ticket:raise") @Post(":id/resolve") resolve(@OidParam("id") id: Types.ObjectId) { return this.tickets.resolve(id); }
}

import { Injectable } from "@nestjs/common";
import { Types } from "mongoose";
import type { TicketDto, TicketSummaryDto } from "@veenix/shared";
import { ctx, currentUser } from "../common/context";
import { notFound } from "../common/errors";
import { tx } from "../common/tx";
import { env } from "../config/env";
import { nextCode } from "../counters/counters";
import { JobModel } from "../jobs/job.model";
import { changed } from "../live/live";
import { mailOps } from "../mail/mail";
import { OrgModel } from "../orgs/org.model";
import { TicketModel, type Ticket } from "./ticket.model";

const DAY_MS = 86_400_000;
const firstLine = (s: string) => s.split("\n")[0].slice(0, 120);

function summary(t: Ticket): TicketSummaryDto {
  return {
    id: String(t._id), number: t.number, title: firstLine(t.messages[0]?.body ?? ""), status: t.status, source: t.source,
    createdAt: t.createdAt, lastMessageAt: t.messages.at(-1)?.at ?? t.createdAt,
  };
}

/** The only writer of tickets: the app, VeenBot and the platform all go through here, so numbering, context and notifications match. */
@Injectable()
export class TicketsService {
  async create(input: { description: string; page: string; source: "app" | "veenbot"; conversationId: Types.ObjectId | null }) {
    const c = ctx(), u = currentUser();
    const body = input.description.trim();
    const failed = await JobModel.find({ orgId: c.orgId, status: "failed", updatedAt: { $gt: new Date(Date.now() - DAY_MS) } })
      .sort({ updatedAt: -1 }).limit(10).lean();
    const t = await tx(async () => {
      const [t] = await TicketModel.create([{
        number: await nextCode("TKT"), raisedBy: u.id, raisedByName: u.name, source: input.source, conversationId: input.conversationId,
        context: { page: input.page, appVersion: env.APP_VERSION, failedJobs: failed.map((j) => ({ type: j.type, lastError: j.lastError, at: j.updatedAt })) },
        messages: [{ side: "firm", authorId: u.id, authorName: u.name, body }],
      }]);
      await this.tellOps(`New ticket ${t.number}`, t.number, body);
      changed({ kind: "ticket", id: String(t._id) });
      return t;
    });
    return { id: String(t._id), number: t.number };
  }

  async list(): Promise<TicketSummaryDto[]> {
    return (await TicketModel.find().sort({ createdAt: -1 }).lean()).map((t) => summary(t as Ticket));
  }

  async get(id: Types.ObjectId | string): Promise<TicketDto> {
    const t = (await TicketModel.findById(id).lean()) as Ticket | null;
    if (!t) throw notFound("Ticket");
    return {
      ...summary(t),
      raisedByName: t.raisedByName,
      context: {
        page: t.context?.page ?? "",
        appVersion: t.context?.appVersion ?? "",
        failedJobs: (t.context?.failedJobs ?? []).map((j) => ({ type: j.type ?? "", lastError: j.lastError ?? null, at: j.at! })),
      },
      messages: t.messages.map((m) => ({ side: m.side, authorName: m.authorName, body: m.body, at: m.at })),
    };
  }

  /** A firm member's reply. Anything not already open goes back to open: the firm is waiting on Veenix again. */
  async reply(id: Types.ObjectId | string, body: string) {
    const u = currentUser();
    await tx(async () => {
      const t = await TicketModel.findOneAndUpdate(
        { _id: id },
        { $push: { messages: { side: "firm", authorId: u.id, authorName: u.name, body: body.trim() } }, $set: { status: "open" } },
        { new: true },
      ).lean();
      if (!t) throw notFound("Ticket");
      await this.tellOps(`Reply on ${t.number}`, t.number, body.trim());
      changed({ kind: "ticket", id: String(t._id) });
    });
  }

  private async tellOps(subject: string, number: string, body: string) {
    const org = await OrgModel.findById(ctx().orgId).select("companyName").lean();
    const who = currentUser().name || currentUser().email;
    await mailOps(`${subject} from ${org?.companyName ?? "a firm"}`, `${number}, from ${who}:\n\n${body}\n\nOpen the platform: ${env.WEB_ORIGIN}/platform`);
  }
}

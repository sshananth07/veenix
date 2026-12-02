import { Injectable } from "@nestjs/common";
import { Types } from "mongoose";
import type { TicketDto, TicketSummaryDto } from "@veenix/shared";
import { ctx, currentUser, getUser } from "../common/context";
import { notFound, rule } from "../common/errors";
import { tx } from "../common/tx";
import { env } from "../config/env";
import { nextCode } from "../counters/counters";
import { JobModel } from "../jobs/job.model";
import { changed } from "../live/live";
import { mailOps, queueMail } from "../mail/mail";
import { OrgModel } from "../orgs/org.model";
import { UserModel } from "../users/user.model";
import { TicketModel, type Ticket } from "./ticket.model";

const DAY_MS = 86_400_000;

/** Who is acting: the signed-in user, or for a WhatsApp approval tap (a member context, no session) the member's account. */
async function author() {
  const u = getUser();
  if (u) return u;
  const id = ctx().userId!;
  const found = await UserModel.findById(id).select("name email").lean();
  return { id, name: found?.name ?? "", email: found?.email ?? "" };
}
const firstLine = (s: string) => s.split("\n")[0].slice(0, 120);

function summary(t: Ticket): TicketSummaryDto {
  return {
    id: String(t._id), number: t.number, title: firstLine(t.messages[0]?.body ?? ""), status: t.status, source: t.source,
    raisedByName: t.raisedByName, createdAt: t.createdAt, lastMessageAt: t.messages.at(-1)?.at ?? t.createdAt,
  };
}

/** The only writer of tickets: the app, VeenBot and the platform all go through here, so numbering, context and notifications match. */
@Injectable()
export class TicketsService {
  async create(input: { description: string; page: string; source: "app" | "veenbot"; conversationId: Types.ObjectId | null }) {
    const c = ctx(), u = await author();
    const body = input.description.trim();
    const failed = await JobModel.find({ orgId: c.orgId, status: "failed", updatedAt: { $gt: new Date(Date.now() - DAY_MS) } })
      .sort({ updatedAt: -1 }).limit(10).lean();
    const t = await tx(async () => {
      const [t] = await TicketModel.create([{
        number: await nextCode("TKT"), raisedBy: u.id, raisedByName: u.name, source: input.source, conversationId: input.conversationId,
        context: { page: input.page, appVersion: env.APP_VERSION, failedJobs: failed.map((j) => ({ type: j.type, lastError: j.lastError, at: j.updatedAt })) },
        messages: [{ side: "firm", authorId: u.id, authorName: u.name, body }],
      }]);
      await this.tellOps(`New ticket ${t.number}`, t, body, u);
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
    const u = await author();
    await tx(async () => {
      const t = await TicketModel.findOneAndUpdate(
        { _id: id },
        { $push: { messages: { side: "firm", authorId: u.id, authorName: u.name, body: body.trim() } }, $set: { status: "open" } },
        { new: true },
      ).lean();
      if (!t) throw notFound("Ticket");
      await this.tellOps(`Reply on ${t.number}`, t, body.trim(), u);
      changed({ kind: "ticket", id: String(t._id) });
    });
  }

  /**
   * The operator's answer, run inside the firm through asPlatform. It sets waiting or resolved only.
   * The raiser is mailed even for a status-only change, so a resolved ticket never goes unnoticed.
   */
  async platformReply(id: Types.ObjectId | string, input: { body: string; status: "waiting" | "resolved" }) {
    const u = currentUser(), body = input.body.trim();
    await tx(async () => {
      const t = await TicketModel.findById(id).lean();
      if (!t) throw notFound("Ticket");
      if (!body && t.status === input.status) throw rule("Write a reply or change the status");
      await TicketModel.updateOne({ _id: id }, {
        $set: { status: input.status },
        ...(body && { $push: { messages: { side: "platform", authorId: u.id, authorName: u.name, body } } }),
      });
      const raiser = await UserModel.findById(t.raisedBy).select("email").lean();
      if (raiser) {
        const what = input.status === "resolved" ? "resolved" : "waiting on you";
        await queueMail({
          to: raiser.email,
          subject: `${t.number}: ${body ? "the Veenix team replied" : `marked ${what}`}`,
          text: `${body ? `${body}\n\n` : ""}Your ticket ${t.number} is ${what}.\n\nOpen it: ${env.WEB_ORIGIN}/support/${id}`,
        });
      }
      changed({ kind: "ticket", id: String(id) });
    });
  }

  private async tellOps(subject: string, t: { _id: unknown; number: string }, body: string, u: { name: string; email: string }) {
    const org = await OrgModel.findById(ctx().orgId).select("companyName").lean();
    const who = u.name || u.email;
    await mailOps(`${subject} from ${org?.companyName ?? "a firm"}`, `${t.number}, from ${who}:\n\n${body}\n\nOpen it: ${env.WEB_ORIGIN}/platform/tickets/${ctx().orgId}/${t._id}`);
  }
}

import { Injectable } from "@nestjs/common";
import { Types } from "mongoose";
import {
  describeBrowser, noticeEmail, type PlatformTicketDto, type TicketAttachmentDto, type TicketActivityDto, type TicketCategory, type TicketDto, type TicketEventDto, type TicketNoteInput,
  type TicketPropertiesInput, type TicketSummaryDto,
} from "@veenix/shared";
import { ctx, currentUser, getUser } from "../common/context";
import { notFound, rule } from "../common/errors";
import { tx } from "../common/tx";
import { env } from "../config/env";
import { nextCode } from "../counters/counters";
import { JobModel } from "../jobs/job.model";
import { changed } from "../live/live";
import { mailOps, queueMail } from "../mail/mail";
import { OrgModel } from "../orgs/org.model";
import { claim, downloadUrl } from "../storage/storage";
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

type Ref = { key: string; name: string };
const event = (type: TicketEventDto["type"], u: { id: unknown; name: string }, from: string | null, to: string | null, at = new Date()) =>
  ({ type, at, actorId: u.id, actorName: u.name, side: getUser()?.platformRole === "superadmin" ? "platform" : "firm", from, to });
/** The firm's view of the status events: closed, reopened, or handed back. A reply that merely reopens a waiting ticket is already a message. */
function activity(t: Ticket): TicketActivityDto[] {
  return (t.events ?? []).flatMap((e): TicketActivityDto[] => {
    if (e.type !== "status") return [];
    const side = e.side ?? (e.to === "open" ? "firm" : "platform"), by = side === "platform" ? "Veenix team" : e.actorName || "A member";
    const kind = e.to === "resolved" ? "resolved" : e.to === "waiting" ? "waiting" : e.from === "resolved" ? "reopened" : null;
    return kind ? [{ kind, at: e.at, by, side }] : [];
  });
}
/** Who is emailed: the raiser, everyone from the firm who replied, and followers, minus anyone who muted. */
const emailed = (t: Ticket, id: unknown) => {
  const me = String(id);
  return !(t.muted ?? []).some((m) => String(m) === me) &&
    [t.raisedBy, ...t.messages.filter((m) => m.side === "firm").map((m) => m.authorId), ...(t.followers ?? [])].some((x) => String(x) === me);
};
const links = (files: Ref[] | undefined): Promise<TicketAttachmentDto[]> =>
  Promise.all((files ?? []).map(async (f) => ({ name: f.name, url: await downloadUrl(f.key, f.name) })));
/** Keeps only files the sender really uploaded, stored under the firm's folder. */
const claimAll = async (refs: Ref[]) => {
  const out: Ref[] = [];
  for (const r of refs) { const c = await claim(r, "files"); out.push({ key: c.path, name: c.name }); }
  return out;
};

function summary(t: Ticket): TicketSummaryDto {
  return {
    id: String(t._id), number: t.number, title: t.subject || firstLine(t.messages[0]?.body ?? ""), status: t.status, source: t.source,
    raisedByName: t.raisedByName, category: t.category ?? "other", createdAt: t.createdAt, lastMessageAt: t.messages.at(-1)?.at ?? t.createdAt,
    lastReply: { side: t.messages.at(-1)?.side ?? "firm", name: t.messages.at(-1)?.authorName ?? t.raisedByName },
  };
}

/** The only writer of tickets: the app, VeenBot and the platform all go through here, so numbering, context and notifications match. */
@Injectable()
export class TicketsService {
  async create(input: { description: string; page: string; source: "app" | "veenbot"; conversationId: Types.ObjectId | null; userAgent?: string; subject?: string; category?: TicketCategory; attachments?: Ref[] }) {
    const c = ctx(), u = await author();
    const body = input.description.trim(), attachments = await claimAll(input.attachments ?? []);
    const failed = await JobModel.find({ orgId: c.orgId, status: "failed", updatedAt: { $gt: new Date(Date.now() - DAY_MS) } })
      .sort({ updatedAt: -1 }).limit(10).lean();
    const t = await tx(async () => {
      const [t] = await TicketModel.create([{
        number: await nextCode("TKT"), raisedBy: u.id, raisedByName: u.name, source: input.source, conversationId: input.conversationId,
        subject: input.subject?.trim() ?? "", category: input.category ?? "other",
        context: { page: input.page, appVersion: env.APP_VERSION, ...describeBrowser(input.userAgent ?? ""), failedJobs: failed.map((j) => ({ type: j.type, lastError: j.lastError, at: j.updatedAt })) },
        messages: [{ side: "firm", authorId: u.id, authorName: u.name, body, attachments }],
        events: [event("raised", u, null, "open")],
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

  private async load(id: Types.ObjectId | string) {
    const t = (await TicketModel.findById(id).lean()) as Ticket | null;
    if (!t) throw notFound("Ticket");
    return t;
  }

  async get(id: Types.ObjectId | string): Promise<TicketDto> {
    const t = await this.load(id);
    const me = getUser()?.id ?? ctx().userId;
    return {
      ...summary(t),
      following: me ? emailed(t, me) : false,
      activity: activity(t),
      context: {
        page: t.context?.page ?? "",
        appVersion: t.context?.appVersion ?? "",
        browser: t.context?.browser ?? "",
        os: t.context?.os ?? "",
        failedJobs: (t.context?.failedJobs ?? []).map((j) => ({ type: j.type ?? "", lastError: j.lastError ?? null, at: j.at! })),
      },
      messages: await Promise.all(t.messages.map(async (m) => ({ side: m.side, authorName: m.authorName, body: m.body, at: m.at, attachments: await links(m.attachments) }))),
    };
  }

  /** The firm's view plus what only operators see: triage, history and internal notes. The platform controller adds the firm. */
  async getForPlatform(id: Types.ObjectId | string): Promise<Omit<PlatformTicketDto, "orgId" | "companyName">> {
    const t = await this.load(id);
    return {
      ...(await this.get(id)),
      priority: t.priority ?? "normal",
      assignee: t.assigneeId ? { id: String(t.assigneeId), name: t.assigneeName ?? "" } : null,
      events: (t.events ?? []).map((e) => ({ type: e.type, at: e.at, actorName: e.actorName ?? "", from: e.from ?? null, to: e.to ?? null })),
      notes: await Promise.all((t.notes ?? []).map(async (n) => ({ authorName: n.authorName ?? "", body: n.body, at: n.at, attachments: await links(n.attachments) }))),
      conversationId: t.conversationId ? String(t.conversationId) : null,
    };
  }

  /** A firm member's reply. Anything not already open goes back to open: the firm is waiting on Veenix again. */
  async reply(id: Types.ObjectId | string, body: string, files: Ref[] = []) {
    const u = await author(), text = body.trim(), attachments = await claimAll(files), at = new Date();
    await tx(async () => {
      const t = await this.load(id);
      await TicketModel.updateOne({ _id: id }, {
        $push: { messages: { side: "firm", authorId: u.id, authorName: u.name, body: text, attachments, at }, ...(t.status !== "open" && { events: event("status", u, t.status, "open", at) }) },
        $set: { status: "open" },
      });
      await this.tellOps(`Reply on ${t.number}`, t, text, u);
      changed({ kind: "ticket", id: String(t._id) });
    });
  }

  /** Follow a ticket you did not start, or mute one you did. */
  async notify(id: Types.ObjectId | string, on: boolean) {
    const u = await author();
    const r = await TicketModel.updateOne({ _id: id }, on ? { $addToSet: { followers: u.id }, $pull: { muted: u.id } } : { $addToSet: { muted: u.id }, $pull: { followers: u.id } });
    if (!r.matchedCount) throw notFound("Ticket");
  }

  /** A member closes a ticket they no longer need help with. A later reply reopens it. */
  async resolve(id: Types.ObjectId | string) {
    const u = await author();
    await tx(async () => {
      const t = await this.load(id);
      if (t.status === "resolved") return;
      await TicketModel.updateOne({ _id: id }, { $set: { status: "resolved" }, $push: { events: event("status", u, t.status, "resolved") } });
      changed({ kind: "ticket", id: String(id) });
    });
  }

  /**
   * The operator's answer, run inside the firm through asPlatform. It sets waiting or resolved only.
   * The raiser is mailed even for a status-only change, so a resolved ticket never goes unnoticed.
   */
  async platformReply(id: Types.ObjectId | string, input: { body: string; status: "waiting" | "resolved"; attachments?: Ref[] }) {
    const u = currentUser(), body = input.body.trim(), attachments = await claimAll(input.attachments ?? []), at = new Date();
    await tx(async () => {
      const t = await TicketModel.findById(id).lean();
      if (!t) throw notFound("Ticket");
      if (!body && t.status === input.status) throw rule("Write a reply or change the status");
      await TicketModel.updateOne({ _id: id }, {
        $set: { status: input.status },
        $push: {
          ...(body && { messages: { side: "platform", authorId: u.id, authorName: u.name, body, attachments, at } }),
          ...(t.status !== input.status && { events: event("status", u, t.status, input.status, at) }),
        },
      });
      const ids = [t.raisedBy, ...t.messages.filter((m) => m.side === "firm").map((m) => m.authorId), ...(t.followers ?? [])].filter((x) => emailed(t as Ticket, x));
      const what = input.status === "resolved" ? "resolved" : "waiting on you";
      for (const to of await UserModel.find({ _id: { $in: ids } }).select("email").lean()) {
        await queueMail({
          to: to.email,
          ...noticeEmail({
            subject: `${t.number}: ${body ? "the Veenix team replied" : `marked ${what}`}`,
            title: body ? `The Veenix team replied to ${t.number}` : `${t.number} is ${what}`,
            body: `${body ? `${body}\n\n` : ""}Ticket ${t.number} is ${what}.`,
            button: { href: `${env.WEB_ORIGIN}/support/${id}`, label: "Open the ticket" },
          }),
        });
      }
      changed({ kind: "ticket", id: String(id) });
    });
  }

  /** Triage by an operator. Only a real change is recorded; assigning needs a platform operator. */
  async setProperties(id: Types.ObjectId | string, input: TicketPropertiesInput) {
    const u = currentUser();
    await tx(async () => {
      const t = await this.load(id);
      const set: Record<string, unknown> = {}, events: ReturnType<typeof event>[] = [];
      if (input.assigneeId !== undefined && String(input.assigneeId ?? "") !== String(t.assigneeId ?? "")) {
        const a = input.assigneeId ? await UserModel.findOne({ _id: input.assigneeId, platformRole: "superadmin" }).select("name").lean() : null;
        if (input.assigneeId && !a) throw rule("Choose an operator");
        set.assigneeId = input.assigneeId ?? null;
        set.assigneeName = a?.name ?? "";
        events.push(event("assigned", u, t.assigneeName || null, a?.name ?? null));
      }
      if (input.priority && input.priority !== (t.priority ?? "normal")) {
        set.priority = input.priority;
        events.push(event("priority", u, t.priority ?? "normal", input.priority));
      }
      if (!events.length) return;
      await TicketModel.updateOne({ _id: id }, { $set: set, $push: { events: { $each: events } } });
      changed({ kind: "ticket", id: String(id) });
    });
  }

  /** An internal note: no email, no status change, never in the firm's view. */
  async addNote(id: Types.ObjectId | string, input: Pick<TicketNoteInput, "body"> & { attachments?: Ref[] }) {
    const u = currentUser(), attachments = await claimAll(input.attachments ?? []);
    const r = await TicketModel.updateOne({ _id: id }, { $push: { notes: { authorId: u.id, authorName: u.name, body: input.body.trim(), attachments } } });
    if (!r.matchedCount) throw notFound("Ticket");
    changed({ kind: "ticket", id: String(id) });
  }

  private async tellOps(subject: string, t: { _id: unknown; number: string }, body: string, u: { name: string; email: string }) {
    const org = await OrgModel.findById(ctx().orgId).select("companyName").lean();
    const who = u.name || u.email;
    await mailOps(`${subject} from ${org?.companyName ?? "a firm"}`, `${t.number}, from ${who}:\n\n${body}\n\nOpen it: ${env.WEB_ORIGIN}/platform/tickets/${ctx().orgId}/${t._id}`);
  }
}

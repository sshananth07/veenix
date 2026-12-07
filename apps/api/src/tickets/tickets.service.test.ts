import { beforeAll, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { runWithCtx, setUser } from "../common/context";
import { env } from "../config/env";
import { AssistantMessageModel } from "../assistant/models";
import { JobModel } from "../jobs/job.model";
import { OrgModel } from "../orgs/org.model";
import { PlatformTicketsController } from "../platform/tickets.controller";
import { UserModel } from "../users/user.model";
import { ensureBucket, newKey, putObject, rememberUpload } from "../storage/storage";
import { asOrg, newId } from "../../test/ctx";
import { TicketModel } from "./ticket.model";
import { TicketsService } from "./tickets.service";

const tickets = new TicketsService();
const org = newId(), other = newId(), member = newId();
const asMember = <T>(fn: () => Promise<T>, o = org) =>
  asOrg(o, async () => { setUser({ id: member, email: "site@x.my", name: "Siti", platformRole: null }); return fn(); }, { userId: member, role: "site_staff", projectScope: [] });
const opsMails = (subject: RegExp) => JobModel.find({ type: "mail.send", "payload.subject": subject }).lean();

describe("TicketsService", () => {
  it("raises a numbered ticket with frozen context and tells ops", async () => {
    env.OPS_ALERT_EMAIL = "ops1@veenix.my, ops2@veenix.my";
    const hour = 3_600_000;
    await JobModel.create([
      { orgId: org, type: "mail.send", status: "failed", lastError: "SMTP down", updatedAt: new Date() },
      { orgId: org, type: "concept.generate", status: "failed", lastError: "old", updatedAt: new Date(Date.now() - 30 * hour) },
      { orgId: other, type: "mail.send", status: "failed", lastError: "not ours", updatedAt: new Date() },
      { orgId: org, type: "mail.send", status: "done", updatedAt: new Date() },
    ], { timestamps: false });

    const { id, number } = await asMember(() => tickets.create({ description: "  Quotation PDF won't open\nIt spins forever  ", page: "/projects/abc", source: "app", conversationId: null }));
    expect(number).toBe("TKT-0001");
    const t = await asMember(() => tickets.get(id));
    expect(t).toMatchObject({ number: "TKT-0001", status: "open", source: "app", raisedByName: "Siti" });
    expect(t.messages).toEqual([expect.objectContaining({ side: "firm", body: "Quotation PDF won't open\nIt spins forever", authorName: "Siti" })]);
    expect(t.context.page).toBe("/projects/abc");
    expect(t.context.appVersion).toEqual(expect.any(String));
    expect(t.context.failedJobs.map((j) => j.lastError)).toEqual(["SMTP down"]);

    const mails = await opsMails(/TKT-0001/);
    expect(mails.map((m) => (m.payload as { to: string }).to).sort()).toEqual(["ops1@veenix.my", "ops2@veenix.my"]);
    expect((await asMember(() => tickets.create({ description: "Second", page: "/", source: "app", conversationId: null }))).number).toBe("TKT-0002");
  });

  it("still raises the ticket when no ops address is set", async () => {
    env.OPS_ALERT_EMAIL = "";
    const { number } = await asMember(() => tickets.create({ description: "No ops", page: "/", source: "app", conversationId: null }), other);
    expect(number).toBe("TKT-0001");
  });

  it("lists only the firm's tickets, newest first", async () => {
    const list = await asMember(() => tickets.list());
    expect(list.map((t) => t.number)).toEqual(["TKT-0002", "TKT-0001"]);
    expect(list[1]).toMatchObject({ title: "Quotation PDF won't open", status: "open", lastMessageAt: expect.any(Date) });
  });

  it("a firm reply reopens a waiting or resolved ticket and tells ops; another firm's ticket is not found", async () => {
    env.OPS_ALERT_EMAIL = "ops1@veenix.my";
    const [first] = (await asMember(() => tickets.list())).slice(-1);
    for (const status of ["waiting", "resolved", "open"] as const) {
      await asMember(() => TicketModel.updateOne({ _id: first.id }, { $set: { status } }));
      await asMember(() => tickets.reply(first.id, `Still broken (${status})`));
      expect((await asMember(() => tickets.get(first.id))).status).toBe("open");
    }
    expect((await asMember(() => tickets.get(first.id))).messages).toHaveLength(4);
    expect((await opsMails(/Reply on TKT-0001/)).length).toBeGreaterThanOrEqual(3);
    await expect(asMember(() => tickets.reply(first.id, "sneaky"), other)).rejects.toThrow("Ticket not found");
  });
});

describe("Platform ticket inbox", () => {
  const operator = { id: newId(), email: "op@veenix.my", name: "Op", platformRole: "superadmin" as const };
  const asOperator = <T>(fn: () => Promise<T>) => runWithCtx(undefined as never, async () => { setUser(operator); return fn(); });
  const inbox = new PlatformTicketsController(tickets);
  const a = newId(), b = newId(), raiser = newId();
  const raiserMails = () => JobModel.find({ type: "mail.send", "payload.to": "raiser@firm.my" }).lean();
  const firstOf = async (o: Types.ObjectId) => new Types.ObjectId((await asOrg(o, () => tickets.list()))[0].id);

  it("lists every firm's tickets with the firm's name, open ones first", async () => {
    await OrgModel.create([{ _id: a, companyName: "Alpha Reno", createdBy: operator.id }, { _id: b, companyName: "Beta Build", createdBy: operator.id }]);
    await UserModel.create({ _id: raiser, authSubject: "rina", email: "raiser@firm.my", name: "Rina" });
    const raise = (o: Types.ObjectId, d: string) => asOrg(o, async () => {
      setUser({ id: raiser, email: "raiser@firm.my", name: "Rina", platformRole: null });
      return tickets.create({ description: d, page: "/", source: "app", conversationId: null });
    }, { userId: raiser });
    const old = await raise(a, "Old and resolved");
    await asOrg(a, () => TicketModel.updateOne({ _id: old.id }, { $set: { status: "resolved" } }));
    await raise(a, "Alpha problem");
    await raise(b, "Beta problem");

    const list = (await asOperator(() => inbox.inbox())).filter((t) => [String(a), String(b)].includes(t.orgId));
    expect(list.map((t) => t.title)).toEqual(["Beta problem", "Alpha problem", "Old and resolved"]);
    expect(list[0]).toMatchObject({ companyName: "Beta Build", raisedByName: "Rina", status: "open" });
  });

  it("a platform reply sets the status, mails the raiser and shows on the firm's side", async () => {
    const id = await firstOf(b);
    await asOperator(() => inbox.reply(b, id, { body: "  Fixed, please retry  ", status: "waiting" }));
    const seen = await asOrg(b, () => tickets.get(id));
    expect(seen.status).toBe("waiting");
    expect(seen.messages.at(-1)).toMatchObject({ side: "platform", authorName: "Op", body: "Fixed, please retry" });
    expect((await raiserMails()).map((m) => (m.payload as { subject: string }).subject)).toEqual([expect.stringMatching(/^TKT-0001: the Veenix team replied/)]);
    expect(await asOperator(() => inbox.get(b, id))).toMatchObject({ companyName: "Beta Build", orgId: String(b), status: "waiting" });
  });

  it("a status-only change adds no message and still mails; no change at all is refused", async () => {
    const id = await firstOf(b);
    await asOperator(() => inbox.reply(b, id, { body: "", status: "resolved" }));
    const seen = await asOrg(b, () => tickets.get(id));
    expect(seen.status).toBe("resolved");
    expect(seen.messages).toHaveLength(2);
    expect(await raiserMails()).toHaveLength(2);
    await expect(asOperator(() => inbox.reply(b, id, { body: "", status: "resolved" }))).rejects.toThrow("Write a reply or change the status");
  });

  it("another firm's ticket is not found; a deleted raiser gets no mail", async () => {
    const id = await firstOf(b);
    await expect(asOperator(() => inbox.reply(a, id, { body: "wrong firm", status: "waiting" }))).rejects.toThrow("Ticket not found");
    await UserModel.deleteOne({ _id: raiser });
    await asOperator(() => inbox.reply(b, id, { body: "Anyone there?", status: "waiting" }));
    expect((await asOrg(b, () => tickets.get(id))).status).toBe("waiting");
    expect(await raiserMails()).toHaveLength(2);
  });
});

describe("Ticket events, triage, notes and files", () => {
  const operator = { id: newId(), email: "op2@veenix.my", name: "Dewi", platformRole: "superadmin" as const };
  const asOperator = <T>(fn: () => Promise<T>) => runWithCtx(undefined as never, async () => { setUser(operator); return fn(); });
  const inbox = new PlatformTicketsController(tickets);
  const o = newId(), raiser = newId();
  const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  const asRaiser = <T>(fn: () => Promise<T>) =>
    asOrg(o, async () => { setUser({ id: raiser, email: "r@firm.my", name: "Rina", platformRole: null }); return fn(); }, { userId: raiser, role: "site_staff", projectScope: [] });
  const view = (id: string) => asOperator(() => inbox.get(o, new Types.ObjectId(id)));
  let id = "";

  beforeAll(async () => {
    await ensureBucket();
    await OrgModel.create({ _id: o, companyName: "Events Reno", createdBy: operator.id });
    await UserModel.create([
      { _id: operator.id, authSubject: "dewi", email: operator.email, name: "Dewi", platformRole: "superadmin" },
      { _id: raiser, authSubject: "rina2", email: "r@firm.my", name: "Rina" },
    ]);
    id = (await asRaiser(() => tickets.create({ description: "Cannot print", page: "/projects/x", source: "app", conversationId: null, userAgent: chrome }))).id;
  });

  it("records who raised it and from which browser", async () => {
    const t = await view(id);
    expect(t.context).toMatchObject({ browser: "Chrome 131", os: "Windows" });
    expect(t.events).toEqual([expect.objectContaining({ type: "raised", actorName: "Rina" })]);
    expect(t).toMatchObject({ priority: "normal", assignee: null, notes: [], conversationId: null });
  });

  it("records every status change with from and to, and nothing when the status stays", async () => {
    await asOperator(() => inbox.reply(o, new Types.ObjectId(id), { body: "Try again", status: "waiting", attachments: [] }));
    await asRaiser(() => tickets.reply(id, "Still broken"));
    await asRaiser(() => tickets.reply(id, "Hello?"));
    await asOperator(() => inbox.reply(o, new Types.ObjectId(id), { body: "", status: "resolved", attachments: [] }));
    const changes = (await view(id)).events.filter((e) => e.type === "status").map((e) => [e.actorName, e.from, e.to]);
    expect(changes).toEqual([["Dewi", "open", "waiting"], ["Rina", "waiting", "open"], ["Dewi", "open", "resolved"]]);
  });

  it("assigns an operator and sets priority, each as an event; only operators can be assigned", async () => {
    const oid = new Types.ObjectId(id);
    await asOperator(() => inbox.setProperties(o, oid, { assigneeId: String(operator.id), priority: "urgent" }));
    expect(await view(id)).toMatchObject({ priority: "urgent", assignee: { id: String(operator.id), name: "Dewi" } });
    await asOperator(() => inbox.setProperties(o, oid, { assigneeId: null }));
    const t = await view(id);
    expect(t.assignee).toBeNull();
    expect(t.events.filter((e) => e.type !== "status" && e.type !== "raised").map((e) => [e.type, e.from, e.to]))
      .toEqual([["assigned", null, "Dewi"], ["priority", "normal", "urgent"], ["assigned", "Dewi", null]]);
    await asOperator(() => inbox.setProperties(o, oid, { priority: "urgent" })); // no change: no event
    expect((await view(id)).events).toHaveLength(t.events.length);
    await expect(asOperator(() => inbox.setProperties(o, oid, { assigneeId: String(raiser) }))).rejects.toThrow("Choose an operator");
  });

  it("keeps notes and events away from the firm, mails nobody and leaves the status alone", async () => {
    const before = await JobModel.countDocuments({ type: "mail.send" });
    await asOperator(() => inbox.note(o, new Types.ObjectId(id), { body: "  Looks like the printer driver  ", attachments: [] }));
    expect((await view(id)).notes).toEqual([expect.objectContaining({ authorName: "Dewi", body: "Looks like the printer driver" })]);
    expect(await JobModel.countDocuments({ type: "mail.send" })).toBe(before);
    expect((await view(id)).status).toBe("resolved");
    const seen = await asRaiser(() => tickets.get(id));
    expect(Object.keys(seen)).not.toContain("notes");
    expect(Object.keys(seen)).not.toContain("events");
    expect(JSON.stringify(seen)).not.toContain("printer driver");
  });

  it("attaches files the sender uploaded, and shows them as links on the message", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const upload = (userId: Types.ObjectId) => asOrg(o, async () => {
      const key = newKey("files", ".png");
      await rememberUpload(key);
      await putObject(key, png, "image/png");
      return key;
    }, { userId });
    const key = await upload(operator.id);
    await asOperator(() => inbox.reply(o, new Types.ObjectId(id), { body: "See screenshot", status: "waiting", attachments: [{ key, name: "fix.png" }] }));
    const seen = await asRaiser(() => tickets.get(id));
    expect(seen.messages.at(-1)!.attachments).toEqual([{ name: "fix.png", url: expect.stringContaining(key) }]);
    const theirs = await upload(newId());
    await expect(asOperator(() => inbox.note(o, new Types.ObjectId(id), { body: "x", attachments: [{ key: theirs, name: "x.png" }] }))).rejects.toThrow("The upload didn't finish");
  });

  it("raises with a subject, category and files; the list shows the subject and who replied last", async () => {
    const key = await asRaiser(async () => {
      const k = newKey("files", ".png");
      await rememberUpload(k);
      await putObject(k, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]), "image/png");
      return k;
    });
    const made = await asRaiser(() => tickets.create({ description: "Spins forever", subject: " Quotation PDF will not open ", category: "quotations", page: "/projects", source: "app", conversationId: null, attachments: [{ key, name: "shot.png" }] }));
    const t = await asRaiser(() => tickets.get(made.id));
    expect(t).toMatchObject({ title: "Quotation PDF will not open", category: "quotations", lastReply: { side: "firm", name: "Rina" } });
    expect(t.messages[0].attachments).toEqual([{ name: "shot.png", url: expect.stringContaining(key) }]);
    await asOperator(() => inbox.reply(o, new Types.ObjectId(made.id), { body: "Looking", status: "waiting", attachments: [] }));
    expect((await asRaiser(() => tickets.get(made.id))).lastReply).toEqual({ side: "platform", name: "Dewi" });
  });

  it("a member resolves a ticket once, as one event; a later reply reopens it", async () => {
    const made = await asRaiser(() => tickets.create({ description: "Fixed itself", page: "", source: "app", conversationId: null }));
    await asRaiser(() => tickets.resolve(made.id));
    await asRaiser(() => tickets.resolve(made.id));
    expect((await asRaiser(() => tickets.get(made.id))).status).toBe("resolved");
    expect((await view(made.id)).events.filter((e) => e.type === "status")).toEqual([expect.objectContaining({ from: "open", to: "resolved", actorName: "Rina" })]);
    await asRaiser(() => tickets.reply(made.id, "Back again"));
    expect((await asRaiser(() => tickets.get(made.id))).status).toBe("open");
  });

  it("follow and mute decide who is emailed; the firm sees handed-back, closed and reopened events", async () => {
    const mate = newId();
    await UserModel.create({ _id: mate, authSubject: "mate1", email: "mate@firm.my", name: "Mei" });
    const asMate = <T>(fn: () => Promise<T>) =>
      asOrg(o, async () => { setUser({ id: mate, email: "mate@firm.my", name: "Mei", platformRole: null }); return fn(); }, { userId: mate, role: "site_staff", projectScope: [] });
    const made = await asRaiser(() => tickets.create({ description: "Printer jams", page: "", source: "app", conversationId: null }));
    expect((await asRaiser(() => tickets.get(made.id))).following).toBe(true);
    expect((await asMate(() => tickets.get(made.id))).following).toBe(false);
    await asMate(() => tickets.notify(made.id, true));
    await asRaiser(() => tickets.notify(made.id, false));
    expect([(await asRaiser(() => tickets.get(made.id))).following, (await asMate(() => tickets.get(made.id))).following]).toEqual([false, true]);

    await asOperator(() => inbox.reply(o, new Types.ObjectId(made.id), { body: "On it", status: "waiting", attachments: [] }));
    const sent = await JobModel.find({ type: "mail.send", "payload.subject": new RegExp(`^${made.number}:`) }).lean();
    expect(sent.map((j) => (j.payload as { to: string }).to)).toEqual(["mate@firm.my"]);

    await asMate(() => tickets.resolve(made.id));
    await asRaiser(() => tickets.reply(made.id, "Still jamming"));
    expect((await asRaiser(() => tickets.get(made.id))).activity.map(({ kind, by, side }) => ({ kind, by, side }))).toEqual([
      { kind: "waiting", by: "Veenix team", side: "platform" },
      { kind: "resolved", by: "Mei", side: "firm" },
      { kind: "reopened", by: "Rina", side: "firm" },
    ]);
  });

  it("returns the VeenBot chat the ticket came from as plain text, and nothing when there is none", async () => {
    const conversationId = newId();
    const via = (await asRaiser(() => tickets.create({ description: "VeenBot raised this", page: "/", source: "veenbot", conversationId }))).id;
    await asOrg(o, () => AssistantMessageModel.create([
      { conversationId, role: "user", text: "My quotation will not open" },
      { conversationId, role: "context", text: "server context" },
      { conversationId, role: "assistant", text: "Let me raise a ticket for you" },
      { conversationId, role: "tool", text: "" },
    ]));
    const chat = await asOperator(() => inbox.transcript(o, new Types.ObjectId(via)));
    expect(chat.messages.map((m) => [m.role, m.text])).toEqual([["user", "My quotation will not open"], ["assistant", "Let me raise a ticket for you"]]);
    expect(await asOperator(() => inbox.transcript(o, new Types.ObjectId(id)))).toEqual({ messages: [] });
  });
});

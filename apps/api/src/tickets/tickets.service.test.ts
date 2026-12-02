import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { runWithCtx, setUser } from "../common/context";
import { env } from "../config/env";
import { JobModel } from "../jobs/job.model";
import { OrgModel } from "../orgs/org.model";
import { PlatformTicketsController } from "../platform/tickets.controller";
import { UserModel } from "../users/user.model";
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

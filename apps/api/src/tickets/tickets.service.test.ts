import { describe, expect, it } from "vitest";
import { setUser } from "../common/context";
import { env } from "../config/env";
import { JobModel } from "../jobs/job.model";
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

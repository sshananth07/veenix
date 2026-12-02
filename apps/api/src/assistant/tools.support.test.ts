import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import "./tools.support";
import { setUser } from "../common/context";
import { TicketModel } from "../tickets/ticket.model";
import { UserModel } from "../users/user.model";
import { asOrg, newId } from "../../test/ctx";
import { approve, type Card } from "./pending";
import { executeTool, type ToolContext } from "./tools";
import { AssistantMessageModel, PendingActionModel } from "./models";

const org = newId(), user = newId();
const signedIn = <T>(fn: () => Promise<T>) => asOrg(org, async () => { setUser({ id: user, email: "aisyah@firm.my", name: "Aisyah", platformRole: null }); return fn(); }, { userId: user, role: "site_staff", projectScope: [] });
// A WhatsApp tap runs as the member with no signed-in session.
const viaWhatsApp = <T>(fn: () => Promise<T>) => asOrg(org, fn, { userId: user, role: "site_staff", projectScope: [] });

async function propose(description: string | null, c: Partial<ToolContext> = {}, as = signedIn) {
  const conversationId = newId(), messageId = newId();
  const r = await as(() => executeTool({ conversationId, messageId, attachments: [], ...c }, { id: String(newId()), name: "propose_report_issue", input: { description } }));
  const action = await as(() => PendingActionModel.findOne({ conversationId }).lean());
  return { r, conversationId, messageId, id: action?._id as Types.ObjectId, card: action?.card as Card };
}

describe("report_issue", () => {
  it("shows a card with the drafted description and raises nothing until approved", async () => {
    const { card } = await propose("VeenBot can't open my quotation");
    expect(card).toMatchObject({ title: "Report a problem to Veenix", missing: [] });
    expect(card.inputs).toEqual([expect.objectContaining({ key: "description", value: "VeenBot can't open my quotation" })]);
    expect(await signedIn(() => TicketModel.countDocuments())).toBe(0);
  });

  it("asks for the description when there is none", async () => {
    const { id, card } = await propose(null);
    expect(card.missing).toEqual(["What went wrong"]);
    await expect(signedIn(() => approve(id))).rejects.toThrow("Fill in: What went wrong");
    const wa = await propose(null, { channel: "whatsapp" });
    expect(wa.r.content).toMatch(/ask for all of these in one message: What went wrong/);
  });

  it("approving raises a VeenBot ticket linked to the chat, with the page the message came from", async () => {
    const { id, conversationId, messageId } = await propose("VeenBot can't open my quotation");
    await signedIn(() => AssistantMessageModel.create({ _id: messageId, conversationId, role: "user", text: "report it", page: { path: "/projects/abc", record: null, rows: [] } }));
    const { result } = await signedIn(() => approve(id));
    expect(result.done).toMatch(/^Sent to the Veenix team as TKT-\d{4}\.$/);
    const t = await signedIn(() => TicketModel.findById(String(result.link).split("/").pop()).lean());
    expect(result.link).toBe(`/support/${t!._id}`);
    expect(t).toMatchObject({ source: "veenbot", raisedByName: "Aisyah", context: { page: "/projects/abc" } });
    expect(t!.conversationId!.equals(conversationId)).toBe(true);
  });

  it("a WhatsApp tap with no signed-in user still records who raised it", async () => {
    await UserModel.create({ _id: user, authSubject: "aisyah", email: "aisyah@firm.my", name: "Aisyah" });
    const { id } = await propose("Quotation PDF is blank", { channel: "whatsapp" }, viaWhatsApp);
    const { result } = await viaWhatsApp(() => approve(id));
    const t = await signedIn(() => TicketModel.findById(String(result.link).split("/").pop()).lean());
    expect(t).toMatchObject({ source: "veenbot", raisedByName: "Aisyah", context: { page: "" } });
    expect(t!.messages[0]).toMatchObject({ body: "Quotation PDF is blank", authorName: "Aisyah" });
  });
});

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import "./tools.project";
import "./tools.documents";
import { createMessage } from "./llm";
import { executeTool } from "./tools";
import { runTurn } from "./turn";
import { AssistantConversationModel, AssistantMessageModel } from "./models";
import { FileModel } from "../files/file.model";
import { PurchaseOrderModel } from "../procurement/purchase-order.model";
import { RfqModel } from "../procurement/rfq.model";
import { ProjectModel } from "../projects/project.model";
import { newKey, putObject } from "../storage/storage";
import { VariationOrderModel } from "../variations/variation-order.model";
import { VendorModel } from "../vendors/vendor.model";
import { asOrg, newId } from "../../test/ctx";

vi.mock("./llm", () => ({ createMessage: vi.fn() }));
const llm = vi.mocked(createMessage);
beforeEach(() => llm.mockReset());

const org = newId(), user = newId();
const asOwner = <T>(fn: () => Promise<T>) => asOrg(org, fn, { userId: user });
let project: Types.ObjectId, other: Types.ObjectId, quoteKey: string;
const day = (d: number) => new Date(Date.UTC(2026, 10, d));
const tc = (conversationId = newId()) => ({ conversationId, messageId: newId(), attachments: [] });
const run = (name: string, input: object, conversationId?: Types.ObjectId) => executeTool(tc(conversationId), { id: String(newId()), name, input });

const usage = { input_tokens: 1, output_tokens: 1, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 2 };
const reply = (output: object[], text = "") => ({ id: "r", status: "completed", output, output_text: text, usage }) as never;
const call = (name: string, args: object, id = String(newId())) => ({ type: "function_call", call_id: id, name, arguments: JSON.stringify(args), id: `fc_${id}`, status: "completed" });

beforeAll(async () => {
  await asOwner(async () => {
    [project, other] = (await ProjectModel.create([{ code: "TD", name: "Taman Desa", clientName: "Tan" }, { code: "BK", name: "Bangsar", clientName: "B" }])).map((p) => p._id);
    quoteKey = newKey("quotes", ".pdf");
    await putObject(quoteKey, Buffer.from("%PDF-1.4 Kim Tiles RM 12,345.67"), "application/pdf");
    const [vendor] = await VendorModel.create([{ name: `Kim Tiles ${newId()}` }]);
    const [rfq] = await RfqModel.create([{
      code: `RFQ-${newId()}`, projectId: project, bomItemId: newId(), quantity: "18 sqm",
      quotes: [{ vendorId: vendor._id, receivedAt: day(10), attachmentPath: quoteKey, attachmentName: "Kim Tiles Q-0915.pdf",
        revisions: [{ round: 1, receivedAt: day(5), attachmentPath: newKey("quotes", ".pdf"), attachmentName: "Kim Tiles first quote.pdf" }] }],
    }]);
    await PurchaseOrderModel.create([{ code: "PO-0012", projectId: project, rfqId: rfq._id, vendorId: vendor._id, description: "Tiling", qty: "1", amount: 1,
      milestones: [{ seq: 1, label: "Deposit", pct: 30, amount: 1, invoiceDate: day(15), invoicePath: newKey("invoices", ".pdf"), invoiceName: "KT-INV-88.pdf" }] }]);
    await VariationOrderModel.create([{ code: "VO-003", projectId: project, description: "Extra niche", attachmentPath: newKey("vo", ".pdf"), attachmentName: "niche sketch.pdf" }]);
    await FileModel.create([
      { projectId: project, name: "BOQ.xlsx", path: newKey("files", ".xlsx"), size: 1, contentType: "x" },
      { projectId: other, name: "other project.pdf", path: newKey("files", ".pdf"), size: 1, contentType: "x" },
    ]);
  });
});

describe("stored documents", () => {
  it("list_documents lists every kind the app can download, newest first, and only the asked project's", async () => {
    const r = await asOwner(() => run("list_documents", { projectId: String(project) }));
    const { documents, more } = JSON.parse(r.content);
    expect(more).toBe(0);
    expect(documents.map((d: { name: string; kind: string }) => [d.name, d.kind.replace(/Kim Tiles [a-f\d]{24}/, "Kim Tiles")])).toEqual([
      ["BOQ.xlsx", "Project file"],
      ["niche sketch.pdf", "Variation order VO-003"],
      ["KT-INV-88.pdf", "Vendor invoice, PO-0012 Deposit"],
      ["Kim Tiles Q-0915.pdf", "Quote from Kim Tiles"],
      ["Kim Tiles first quote.pdf", "Quote from Kim Tiles, round 1"],
    ]);
    expect(documents.every((d: { ref: string }) => /^(file|quote|quoterev|invoice|vo):[a-f\d]{24}$/.test(d.ref))).toBe(true);
  });

  it("a member sees no documents of a project outside their scope, and can't read them by ref", async () => {
    const staff = <T>(fn: () => Promise<T>) => asOrg(org, fn, { userId: newId(), role: "site_staff", projectScope: [other] });
    expect(await staff(() => run("list_documents", { projectId: String(project) }))).toMatchObject({ isError: true, content: "Project not found" });
    const quote = JSON.parse((await asOwner(() => run("list_documents", { projectId: String(project) }))).content).documents.find((d: { kind: string }) => d.kind.startsWith("Quote from") && !d.kind.includes("round"));
    expect(await staff(() => run("read_document", { ref: quote.ref }))).toMatchObject({ isError: true, content: "Document not found" });
    expect(await asOwner(() => run("read_document", { ref: "nonsense" }))).toMatchObject({ isError: true, content: "Document not found" });
  });

  it("a read document reaches the model on that turn only, as a file inside the tool result", async () => {
    const quote = JSON.parse((await asOwner(() => run("list_documents", { projectId: String(project) }))).content).documents.find((d: { name: string }) => d.name === "Kim Tiles Q-0915.pdf");
    const { conv, msg } = await asOwner(async () => {
      const [c] = await AssistantConversationModel.create([{ userId: user, channel: "app" }]);
      const [m] = await AssistantMessageModel.create([{ conversationId: c._id, role: "user", text: "what did Kim Tiles quote?" }]);
      await AssistantMessageModel.updateOne({ _id: m._id }, { $set: { turnOf: m._id } });
      return { conv: c._id, msg: m._id };
    });
    llm.mockResolvedValueOnce(reply([call("read_document", { ref: quote.ref })])).mockResolvedValueOnce(reply([], "RM 12,345.67 in Kim Tiles Q-0915.pdf"));
    await asOwner(() => runTurn(conv, msg));
    const output = (llm.mock.calls[1][0].input as { type?: string; output?: unknown }[]).find((i) => i.type === "function_call_output")!.output;
    expect(output).toEqual([
      { type: "input_text", text: 'Read "Kim Tiles Q-0915.pdf". Its contents follow.' },
      { type: "input_text", text: '[Document "Kim Tiles Q-0915.pdf"]' },
      { type: "input_file", filename: "Kim Tiles Q-0915.pdf", file_data: expect.stringMatching(/^data:application\/pdf;base64,/) },
    ]);

    // The next message replays the tool's text only.
    const [next] = await asOwner(() => AssistantMessageModel.create([{ conversationId: conv, role: "user", text: "thanks" }]));
    await asOwner(() => AssistantMessageModel.updateOne({ _id: next._id }, { $set: { turnOf: next._id } }));
    llm.mockResolvedValueOnce(reply([], "ok"));
    await asOwner(() => runTurn(conv, next._id));
    const later = (llm.mock.calls[2][0].input as { type?: string; output?: unknown }[]).find((i) => i.type === "function_call_output")!.output;
    expect(later).toBe('Read "Kim Tiles Q-0915.pdf". Its contents follow.');
  });

  it("an attachment ref opens a document from this chat only", async () => {
    const { conv, ref } = await asOwner(async () => {
      const [c] = await AssistantConversationModel.create([{ userId: user, channel: "app" }]);
      const [m] = await AssistantMessageModel.create([{ conversationId: c._id, role: "user", text: "here", attachments: [{ key: quoteKey, name: "quote.pdf", kind: "document" }] }]);
      return { conv: c._id, ref: `attachment:${m._id}:0` };
    });
    expect(await asOwner(() => run("read_document", { ref }, conv))).toMatchObject({ isError: false, content: 'Read "quote.pdf". Its contents follow.' });
    expect(await asOwner(() => run("read_document", { ref }, newId()))).toMatchObject({ isError: true, content: "Document not found" });
  });
});

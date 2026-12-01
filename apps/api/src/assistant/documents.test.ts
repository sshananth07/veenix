import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import "./tools.project";
import { createMessage } from "./llm";
import { postMessage } from "./assistant.controller";
import { documentParts, TEXT_CAP, xlsxText } from "./documents";
import { runTurn } from "./turn";
import { AssistantConversationModel, AssistantMessageModel } from "./models";
import { newKey, putObject, rememberUpload } from "../storage/storage";
import { asOrg, newId } from "../../test/ctx";

vi.mock("./llm", () => ({ createMessage: vi.fn() }));
const llm = vi.mocked(createMessage);
beforeEach(() => llm.mockReset());

const org = newId(), user = newId();
const as = <T>(fn: () => Promise<T>) => asOrg(org, fn, { userId: user });
const stored = (ext: string, body: Buffer, type = "application/octet-stream") =>
  as(async () => {
    const key = newKey("attachments", ext);
    await rememberUpload(key);
    await putObject(key, body, type);
    return key;
  });

async function boq() {
  const wb = new ExcelJS.Workbook();
  const sum = wb.addWorksheet("Summary");
  sum.addRow(["Item", "Amount", "SST"]);
  sum.addRow(["Electrical", { formula: "Electrical!B3", result: 12345.67 }, 0.06]);
  sum.getCell("C2").numFmt = "0%";
  sum.addRow(["Valid until", new Date(Date.UTC(2026, 11, 15))]);
  sum.mergeCells("A5:C5");
  sum.getCell("A5").value = { richText: [{ text: "Prices " }, { text: "exclude SST" }] };
  const el = wb.addWorksheet("Electrical");
  el.addRow(["Point", "Cost"]);
  el.addRow(["13A socket x 12", 1440]);
  el.addRow(["Total", { formula: "SUM(B2:B2)+10905.67", result: 12345.67 }]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("reading documents", () => {
  it("Excel cells reach the model exactly: formula results, percentages, dates, merged cells once, every sheet", async () => {
    const t = await xlsxText(await boq());
    expect(t).toContain('Sheet "Summary"');
    expect(t).toContain('Sheet "Electrical"');
    expect(t).toContain("2\tElectrical\t12345.67\t6%");
    expect(t).toContain("3\tValid until\t2026-12-15");
    expect(t).toContain("3\tTotal\t12345.67");
    expect(t.match(/Prices exclude SST/g)).toHaveLength(1);
    expect(t).not.toContain("SUM(");
  });

  it("cuts a long workbook at whole sheets, or a huge first sheet at whole rows, and says what was read", async () => {
    const wide = (n: number) => {
      const wb = new ExcelJS.Workbook();
      for (let s = 1; s <= n; s++) {
        const ws = wb.addWorksheet(`S${s}`);
        for (let r = 0; r < 300; r++) ws.addRow([`line ${r}`, "x".repeat(60)]);
      }
      return wb;
    };
    const sheets = await xlsxText(Buffer.from(await wide(5).xlsx.writeBuffer()));
    expect(sheets.length).toBeLessThan(TEXT_CAP + 200);
    expect(sheets).toMatch(/\[Cut: only the first \d of 5 sheets was read\. Tell the user which part you read\.\]$/);

    const big = new ExcelJS.Workbook();
    const ws = big.addWorksheet("BOQ");
    for (let r = 0; r < 2000; r++) ws.addRow([`item ${r}`, "y".repeat(60)]);
    big.addWorksheet("Notes").addRow(["n"]);
    const rows = await xlsxText(Buffer.from(await big.xlsx.writeBuffer()));
    expect(rows).toMatch(/\[Cut: only the first \d+ rows of sheet "BOQ" \(the other 1 sheet\(s\) weren't read\) was read\./);
    expect(rows.length).toBeLessThan(TEXT_CAP + 200);
  });

  it("Word keeps its tables; PDFs go as files; images go as high-detail drawings; old formats get a save-as message", async () => {
    const [word] = await as(async () => documentParts({ key: await stored(".docx", readFileSync(resolve("evals/fixtures/payment-terms.docx"))), name: "contract.docx" }));
    expect(word).toMatchObject({ type: "input_text" });
    const html = (word as { text: string }).text;
    expect(html).toContain('[Document "contract.docx"]');
    expect(html).toMatch(/<table>.*Tiling complete.*40%.*RM 19,400\.00.*<\/table>/s);

    const pdf = await as(async () => documentParts({ key: await stored(".pdf", Buffer.from("%PDF-1.4 quote")), name: "Kim Tiles quote" }));
    expect(pdf[1]).toEqual({ type: "input_file", filename: "Kim Tiles quote.pdf", file_data: `data:application/pdf;base64,${Buffer.from("%PDF-1.4 quote").toString("base64")}` });

    const plan = await as(async () => documentParts({ key: await stored(".png", Buffer.from("png")), name: "floor plan.png" }));
    expect(plan[1]).toMatchObject({ type: "input_image", detail: "high", image_url: expect.stringMatching(/^data:image\/png;base64,/) });

    // Never fetched: there is nothing at this key.
    expect(await as(() => documentParts({ key: "orgs/x/files/none.xls", name: "old boq.xls" }))).toEqual([
      { type: "input_text", text: '[Document "old boq.xls"] is an old Excel file that can\'t be read. Tell the user: "Please save it as .xlsx and send it again."' },
    ]);

    const broken = await as(async () => documentParts({ key: await stored(".xlsx", Buffer.from("PK\u0003\u0004 not really")), name: "locked.xlsx" }));
    expect((broken[0] as { text: string }).text).toContain("couldn't be opened");
  });
});

describe("documents attached in app chat", () => {
  it("are claimed as documents, sent to the model on their turn, and named afterwards", async () => {
    const xlsx = await stored(".xlsx", await boq());
    await expect(as(async () => postMessage({ conversationId: null, projectId: null, text: "old file", photos: [], documents: [{ key: await stored(".doc", Buffer.from("x")), name: "a.doc" }], page: null })))
      .rejects.toThrow("Save older .doc or .xls files as .docx or .xlsx first");

    const { conversationId } = await as(() => postMessage({ conversationId: null, projectId: null, text: "what's the electrical total?", photos: [], documents: [{ key: xlsx, name: "BOQ.xlsx" }], page: null }));
    const [first] = await as(() => AssistantMessageModel.find({ conversationId, role: "user" }).lean());
    expect(first.attachments).toMatchObject([{ key: xlsx, name: "BOQ.xlsx", kind: "document" }]);

    llm.mockResolvedValueOnce({ id: "r", status: "completed", output: [], output_text: "RM 12,345.67", usage: { input_tokens: 1, output_tokens: 1, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 2 } } as never);
    await as(() => runTurn(first.conversationId, first._id));
    expect(JSON.stringify(llm.mock.calls[0][0].input)).toContain("12345.67");

    // A later message: the document is named, not sent again.
    const conv = await as(() => AssistantConversationModel.findById(conversationId).lean());
    const [next] = await as(() => AssistantMessageModel.create([{ conversationId: conv!._id, role: "user", text: "thanks" }]));
    await as(() => AssistantMessageModel.updateOne({ _id: next._id }, { $set: { turnOf: next._id } }));
    llm.mockResolvedValueOnce({ id: "r", status: "completed", output: [], output_text: "ok", usage: { input_tokens: 1, output_tokens: 1, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 2 } } as never);
    await as(() => runTurn(conv!._id, next._id));
    const later = JSON.stringify(llm.mock.calls[1][0].input);
    expect(later).toContain(`[document \\"BOQ.xlsx\\" is no longer in view; read_document with ref \\"attachment:${first._id}:0\\" opens it again]`);
    expect(later).not.toContain("12345.67");
  });
});

describe("Excel layout", () => {
  it("sizes the column header by cells with values, not by formatting", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Styled");
    ws.addRow(["Total", 100]);
    ws.getCell("XFD1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFF0000" } };
    const t = await xlsxText(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(t).toBe('Sheet "Styled"\n\tA\tB\n1\tTotal\t100');
  });
});

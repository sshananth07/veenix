import { extname } from "node:path";
import { Logger } from "@nestjs/common";
import ExcelJS from "exceljs";
import mammoth from "mammoth";
import type OpenAI from "openai";
import { CONTENT_TYPES } from "@veenix/shared";
import { getObject } from "../storage/storage";

/** Characters of extracted Word or Excel text the model sees, about 15k tokens. Past it the text is cut and the model is told what it read. */
export const TEXT_CAP = 60_000;

const log = new Logger("Documents");
const IMAGES = [".png", ".jpg", ".jpeg", ".webp"];
const LEGACY: Record<string, string> = { ".doc": "Word", ".xls": "Excel" };

type Part = OpenAI.Responses.ResponseInputText | OpenAI.Responses.ResponseInputImage | OpenAI.Responses.ResponseInputFile;
const text = (t: string): Part => ({ type: "input_text", text: t });

/**
 * A stored document as model input. PDFs go to OpenAI as files (scanned pages included); an image is a drawing, read at high
 * detail; Word and Excel are turned into text here, so cell values reach the model exactly.
 */
export async function documentParts(doc: { key: string; name: string }): Promise<Part[]> {
  const ext = extname(doc.key).toLowerCase();
  const head = `[Document "${doc.name}"]`;
  if (LEGACY[ext]) return [text(`${head} is an old ${LEGACY[ext]} file that can't be read. Tell the user: "Please save it as ${ext}x and send it again."`)];

  const bytes = await getObject(doc.key);
  if (ext === ".pdf") {
    const filename = /\.pdf$/i.test(doc.name) ? doc.name : `${doc.name}.pdf`;
    return [text(head), { type: "input_file", filename, file_data: `data:application/pdf;base64,${bytes.toString("base64")}` }];
  }
  if (IMAGES.includes(ext)) {
    return [text(`${head} a drawing or scanned page`), { type: "input_image", detail: "high", image_url: `data:${CONTENT_TYPES[ext]};base64,${bytes.toString("base64")}` }];
  }
  try {
    const body = ext === ".docx" ? capText(await docxText(bytes), "document") : await xlsxText(bytes);
    return [text(`${head}\n${body}`)];
  } catch (e) {
    log.warn(`${doc.key} not readable: ${e instanceof Error ? e.message : e}`);
    return [text(`${head} couldn't be opened. It may be damaged or password-protected. Tell the user.`)];
  }
}

const cutNote = (what: string) => `\n[Cut: only ${what} was read. Tell the user which part you read.]`;

function capText(t: string, kind: string) {
  if (t.length <= TEXT_CAP) return t;
  return t.slice(0, TEXT_CAP) + cutNote(`the first ${Math.floor((TEXT_CAP / t.length) * 100)}% of the ${kind}`);
}

/** Word as HTML: headings and tables keep their shape. Embedded images are dropped. */
export async function docxText(bytes: Buffer) {
  const { value } = await mammoth.convertToHtml({ buffer: bytes }, { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) });
  return value.replace(/<img[^>]*>/g, "").replace(/<a id="[^"]*"><\/a>/g, "");
}

/** Excel as one block per sheet: a header row of column letters, then each row's number and its cells, tab-separated. */
export async function xlsxText(bytes: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const sheets = wb.worksheets.filter((ws) => ws.state !== "veryHidden");
  const out: string[] = [];
  let used = 0;
  for (const [i, ws] of sheets.entries()) {
    const lines = sheetLines(ws);
    const block = lines.join("\n");
    if (used + block.length <= TEXT_CAP) {
      out.push(block);
      used += block.length + 1;
      continue;
    }
    if (i === 0) {
      // The first sheet alone is too big: keep whole rows up to the cap.
      let rows = 1;
      while (rows < lines.length && used + lines.slice(0, rows + 1).join("\n").length <= TEXT_CAP) rows++;
      out.push(lines.slice(0, rows).join("\n"));
      const rest = sheets.length > 1 ? ` (the other ${sheets.length - 1} sheet(s) weren't read)` : "";
      return out.join("\n\n") + cutNote(`the first ${rows - 2} rows of sheet "${ws.name}"${rest}`);
    }
    return out.join("\n\n") + cutNote(`the first ${i} of ${sheets.length} sheets`);
  }
  return out.join("\n\n") || "(no cells)";
}

function sheetLines(ws: ExcelJS.Worksheet) {
  const rows: string[] = [];
  let width = 0; // the last column holding a value; formatting alone can stretch columnCount to XFD
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      if (cell.isMerged && cell.master !== cell) return; // a merged range's value is shown once, at its top-left cell
      const t = cellText(cell);
      if (t) cells[col - 1] = t;
    });
    width = Math.max(width, cells.length);
    if (cells.length) rows.push([String(n), ...Array.from(cells, (c) => c ?? "")].join("\t"));
  });
  return [`Sheet "${ws.name}"`, ["", ...Array.from({ length: width }, (_, c) => columnLetter(c + 1))].join("\t"), ...rows];
}

const columnLetter = (n: number): string => (n > 26 ? columnLetter(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));

/** The cell's stored value, never a rounded display. A formula shows its last computed result. */
export function cellText(cell: { value: ExcelJS.CellValue; numFmt?: string }): string {
  return valueText(cell.value, cell.numFmt ?? "");
}

function valueText(v: ExcelJS.CellValue, numFmt: string): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return numFmt.includes("%") ? `${+(v * 100).toPrecision(12)}%` : String(v);
  if (typeof v === "string" || typeof v === "boolean") return String(v).replace(/[\t\r\n]+/g, " ");
  if (v instanceof Date) {
    const iso = v.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
  }
  if ("richText" in v) return v.richText.map((r) => r.text).join("").replace(/[\t\r\n]+/g, " ");
  if ("result" in v) return valueText(v.result as ExcelJS.CellValue, numFmt);
  if ("formula" in v || "sharedFormula" in v) return ""; // never calculated, so there is no value to show
  if ("text" in v) return String(v.text);
  if ("error" in v) return String(v.error);
  return "";
}

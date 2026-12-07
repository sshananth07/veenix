import { Types } from "mongoose";
import { z } from "zod";
import { notFound } from "../common/errors";
import { FilesService, type DownloadKind } from "../files/files.service";
import { FileModel } from "../files/file.model";
import { PurchaseOrderModel } from "../procurement/purchase-order.model";
import { RfqModel } from "../procurement/rfq.model";
import { loadProject } from "../projects/project.model";
import { VariationOrderModel } from "../variations/variation-order.model";
import { VendorModel } from "../vendors/vendor.model";
import { AssistantMessageModel } from "./models";
import { defineTool } from "./tools";

const files = new FilesService();
const MAX_LISTED = 50;

type Listed = { ref: string; name: string; kind: string; date: Date | null };

defineTool({
  name: "list_documents",
  description: "A project's stored documents, newest first: project files, vendor quote attachments and their revisions, vendor invoices on PO milestones, and VO attachments. Each has a ref for read_document.",
  input: z.strictObject({ projectId: z.string().regex(/^[a-f\d]{24}$/i, "Use an id from a tool result") }),
  permission: "project:read",
  level: "read",
  run: async ({ projectId }) => {
    const project = await loadProject(projectId); // 404 outside the member's projects
    const [projectFiles, rfqs, pos, vos] = await Promise.all([
      FileModel.find({ projectId: project._id }).select("name createdAt").lean(),
      RfqModel.find({ projectId: project._id }).select("quotes").lean(),
      PurchaseOrderModel.find({ projectId: project._id }).select("code milestones").lean(),
      VariationOrderModel.find({ projectId: project._id, attachmentPath: { $ne: null } }).select("code attachmentName createdAt").lean(),
    ]);
    const vendorIds = rfqs.flatMap((r) => r.quotes.map((q) => q.vendorId));
    const vendors = new Map((await VendorModel.find({ _id: { $in: vendorIds } }).select("name").lean()).map((v) => [String(v._id), v.name]));

    const out: Listed[] = projectFiles.map((f) => ({ ref: `file:${f._id}`, name: f.name, kind: "Project file", date: f.createdAt }));
    for (const q of rfqs.flatMap((r) => r.quotes)) {
      const vendor = vendors.get(String(q.vendorId)) ?? "a vendor";
      if (q.attachmentPath) out.push({ ref: `quote:${q._id}`, name: q.attachmentName ?? "quote", kind: `Quote from ${vendor}`, date: q.receivedAt ?? null });
      for (const r of q.revisions) if (r.attachmentPath) out.push({ ref: `quoterev:${r._id}`, name: r.attachmentName ?? "quote", kind: `Quote from ${vendor}, round ${r.round}`, date: r.receivedAt });
    }
    for (const po of pos) {
      for (const m of po.milestones) if (m.invoicePath) out.push({ ref: `invoice:${m._id}`, name: m.invoiceName ?? "invoice", kind: `Vendor invoice, ${po.code} ${m.label}`, date: m.invoiceDate ?? null });
    }
    for (const vo of vos) out.push({ ref: `vo:${vo._id}`, name: vo.attachmentName ?? "VO", kind: `Variation order ${vo.code}`, date: vo.createdAt });

    out.sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
    return { content: JSON.stringify({ documents: out.slice(0, MAX_LISTED).map((d) => ({ ...d, date: d.date?.toISOString().slice(0, 10) ?? null })), more: Math.max(0, out.length - MAX_LISTED) }) };
  },
});

defineTool({
  name: "read_document",
  description: "Open a document to answer from it: a ref from list_documents, or an attachment ref from earlier in this chat. Name the document in your answer.",
  input: z.strictObject({ ref: z.string().trim().max(80) }),
  permission: "project:read",
  level: "read",
  run: async ({ ref }, c) => {
    const doc = await locate(ref, c.conversationId);
    return { content: `Read "${doc.name}". Its contents follow.`, files: [doc] };
  },
});

/** The stored file behind a ref, through the same scoped lookups as the app's download links. */
async function locate(ref: string, conversationId: Types.ObjectId): Promise<{ key: string; name: string }> {
  const attached = /^attachment:([a-f\d]{24}):(\d+)$/i.exec(ref);
  if (attached) {
    const m = await AssistantMessageModel.findOne({ _id: attached[1], conversationId, role: "user" }).select("attachments").lean();
    const a = m?.attachments[Number(attached[2])];
    if (a?.kind !== "document") throw notFound("Document");
    return { key: a.key, name: a.name };
  }
  const stored = /^(file|quote|quoterev|invoice|vo):([a-f\d]{24})$/i.exec(ref);
  if (!stored) throw notFound("Document");
  const found = await files.locate(stored[1].toLowerCase() as DownloadKind, new Types.ObjectId(stored[2]));
  if (!found?.key) throw notFound("Document");
  return { key: found.key, name: found.name ?? "document" };
}

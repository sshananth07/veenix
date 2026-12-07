import { Types, type Model } from "mongoose";
import { can, type AssistantPageInput, type Permission, type Role, type SearchResultDto } from "@veenix/shared";
import { ctx } from "../common/context";
import { InvoiceModel } from "../billing/invoice.model";
import { LeadModel } from "../leads/lead.model";
import { PurchaseOrderModel } from "../procurement/purchase-order.model";
import { ProjectModel } from "../projects/project.model";
import { QuotationModel } from "../quotations/quotation.model";
import { VendorModel } from "../vendors/vendor.model";
import { AssistantConversationModel } from "./models";

type Kind = SearchResultDto["kind"];
export type Ref = { kind: Kind; id: string };

const MAX = 10;
const IDLE_MS = 7 * 86_400_000;
const SEARCH_TOP = 3; // a search's best matches; the rest are rarely what "that one" means

// Reads go through each model's tenant plugin, so a project outside the member's scope simply isn't found.
const KINDS: Record<Kind, { model: Model<any>; permission: Permission; select: string; label: (d: any) => string }> = { // eslint-disable-line @typescript-eslint/no-explicit-any
  project: { model: ProjectModel, permission: "project:read", select: "name code", label: (d) => `${d.name} (${d.code})` },
  lead: { model: LeadModel, permission: "lead:read", select: "name code", label: (d) => `${d.name} (${d.code})` },
  vendor: { model: VendorModel, permission: "vendor:read", select: "name", label: (d) => d.name },
  quotation: { model: QuotationModel, permission: "project:read", select: "code", label: (d) => d.code },
  po: { model: PurchaseOrderModel, permission: "project:read", select: "code", label: (d) => d.code },
  invoice: { model: InvoiceModel, permission: "project:read", select: "code", label: (d) => d.code },
};
const INPUT_FIELDS: Record<string, Kind> = { projectId: "project", leadId: "lead", vendorId: "vendor", invoiceId: "invoice", poId: "po" };
const isId = (v: unknown): v is string => typeof v === "string" && /^[a-f\d]{24}$/i.test(v);

/** The records a successful tool call found or acted on. */
export function refsFromCall(name: string, input: unknown, result: string): Ref[] {
  if (name === "search_records") {
    try {
      return (JSON.parse(result) as SearchResultDto[]).slice(0, SEARCH_TOP).map((r) => ({ kind: r.kind, id: r.refId }));
    } catch {
      return [];
    }
  }
  if (!input || typeof input !== "object") return [];
  return Object.entries(input).flatMap(([k, v]) => (INPUT_FIELDS[k] && isId(v) ? [{ kind: INPUT_FIELDS[k], id: v }] : []));
}

/** What an approved action made (a new lead, a new project). */
export const refsFromResult = (result: Record<string, unknown>) => refsFromCall("", { leadId: result.leadId, projectId: result.projectId }, "");

/** Moves the records to the front, dropping repeats and keeping the 10 latest. One atomic update: read tools run in parallel. */
export async function touch(conversationId: Types.ObjectId, refs: Ref[]) {
  if (!refs.length) return;
  const now = new Date();
  const fresh = [...new Map(refs.map((r) => [`${r.kind}:${r.id}`, r])).values()];
  const keys = fresh.map((r) => `${r.kind}:${r.id}`);
  await AssistantConversationModel.updateOne({ _id: conversationId }, [{
    $set: {
      workingSet: {
        $slice: [{
          $concatArrays: [
            fresh.map((r) => ({ kind: r.kind, id: new Types.ObjectId(r.id), usedAt: now })),
            { $filter: { input: { $ifNull: ["$workingSet", []] }, cond: { $not: [{ $in: [{ $concat: ["$$this.kind", ":", { $toString: "$$this.id" }] }, keys] }] } } },
          ],
        }, MAX],
      },
    },
  }]);
}

/** For the turn's context message: the remembered records this member can see now, most recent first. */
/**
 * "kind label, id …" for each record the member may see now, in the order given. The rest are dropped, saying nothing
 * about them: a project outside their scope isn't found, a lead needs lead:read. The ids may come from the browser.
 */
export async function describeRefs(refs: { kind: string; id: Types.ObjectId | string }[]): Promise<string[]> {
  const role = ctx().role as Role;
  const visible = refs.filter((r) => r.kind in KINDS && can(role, KINDS[r.kind as Kind].permission) && isId(String(r.id)));
  const byKind = new Map<Kind, string[]>();
  for (const r of visible) byKind.set(r.kind as Kind, [...(byKind.get(r.kind as Kind) ?? []), String(r.id)]);
  const labels = new Map<string, string>();
  for (const [kind, ids] of byKind) {
    const k = KINDS[kind];
    // Names are typed by users and this goes in a developer message: one line, short, so a name can't pose as an instruction block.
    for (const d of await k.model.find({ _id: { $in: ids } }).select(k.select).lean()) labels.set(`${kind}:${d._id}`, k.label(d).replace(/\s+/g, " ").slice(0, 80));
  }
  return visible.flatMap((r) => (labels.has(`${r.kind}:${r.id}`) ? [`${r.kind} ${labels.get(`${r.kind}:${r.id}`)}, id ${r.id}`] : []));
}

export async function workingSetText(conversation: { workingSet?: { kind: string; id: Types.ObjectId; usedAt: Date }[] }): Promise<string | null> {
  const lines = await describeRefs((conversation.workingSet ?? []).filter((r) => r.usedAt.getTime() > Date.now() - IDLE_MS));
  return lines.length ? ["Records from this conversation, most recent first. \"That lead\" or \"it\" usually means the latest one of that kind:", ...lines.map((l) => `- ${l}`)].join("\n") : null;
}

/** What the user is looking at, for the turn's context message. "This" means the record on screen. */
export async function pageText(page: AssistantPageInput | null | undefined): Promise<string | null> {
  if (!page) return null;
  const [record] = page.record ? await describeRefs([page.record]) : [];
  const rows = await describeRefs(page.rows);
  return [
    `They're on the page ${page.path} in Veenix.`,
    ...(record ? [`On screen: ${record}. "This" or "it" means this record unless they name another.`] : []),
    ...(rows.length ? ["The list on screen, top to bottom (\"the second one\" counts from the top):", ...rows.map((r, i) => `${i + 1}. ${r}`)] : []),
  ].join("\n");
}

import { LeadModel } from "../leads/lead.model";
import { ProjectModel } from "../projects/project.model";
import { VendorModel } from "../vendors/vendor.model";
import { QuotationModel } from "../quotations/quotation.model";
import { PurchaseOrderModel } from "../procurement/purchase-order.model";
import mongoose from "mongoose";
import { InvoiceModel } from "../billing/invoice.model";
import { runWithCtx, systemCtx } from "../common/context";
import { OrgModel } from "../orgs/org.model";
import { ensureSearchIndex, indexEntry } from "./search";

/**
 * Makes the database ready for search without anyone running a command, and says what it fixed. Runs at startup and
 * on every cron run, so a fresh cluster or a restarted local container heals itself; cheap when nothing is wrong.
 * - Collection indexes: missing ones are added. Nothing is dropped (`pnpm --filter api db:indexes` still does that).
 * - The Atlas Search index: created when missing, updated only when its definition changed.
 * - Search entries: rebuilt for every organisation when there are none.
 */
export async function ensureSearchReady(): Promise<string[]> {
  const fixed: string[] = [];
  const results = await Promise.allSettled(mongoose.modelNames().map((n) => mongoose.model(n).createIndexes()));
  results.forEach((r, i) => r.status === "rejected" && fixed.push(`indexes for ${mongoose.modelNames()[i]} failed: ${r.reason instanceof Error ? r.reason.message : r.reason}`));
  const change = await ensureSearchIndex();
  if (change) fixed.push(`search index ${change}`);
  // The raw count: the tenant plugin refuses estimatedDocumentCount on SearchEntryModel.
  if ((await mongoose.connection.collection("search_entries").estimatedDocumentCount()) === 0) {
    const orgIds = (await OrgModel.find().select("_id").lean()).map((o) => o._id);
    for (const orgId of orgIds) await runWithCtx(systemCtx(orgId), reindexOrg);
    if (orgIds.length) fixed.push(`search entries rebuilt for ${orgIds.length} organisation(s)`);
  }
  return fixed;
}

/** Rewrites the current organisation's search entries from its records, for data written outside the services (seeds, migrations). */
export async function reindexOrg() {
  const projects = await ProjectModel.find().select("name code clientName city").lean();
  const vendors = await VendorModel.find().select("name type location").lean();
  const projectName = new Map(projects.map((p) => [String(p._id), p.name]));
  const vendorName = new Map(vendors.map((v) => [String(v._id), v.name]));
  for (const l of await LeadModel.find().select("name code phone city").lean()) indexEntry({ kind: "lead", refId: l._id, projectId: null, title: l.name, subtitle: [l.code, l.city].filter(Boolean).join(" · "), keywords: l.phone });
  for (const p of projects) indexEntry({ kind: "project", refId: p._id, projectId: p._id, title: p.name, subtitle: [p.code, p.clientName, p.city].filter(Boolean).join(" · ") });
  for (const v of vendors) indexEntry({ kind: "vendor", refId: v._id, projectId: null, title: v.name, subtitle: [v.type, v.location].filter(Boolean).join(" · ") });
  for (const q of await QuotationModel.find().select("code projectId").lean()) indexEntry({ kind: "quotation", refId: q._id, projectId: q.projectId, title: q.code, subtitle: projectName.get(String(q.projectId)) ?? "" });
  for (const po of await PurchaseOrderModel.find().select("code projectId vendorId").lean()) indexEntry({ kind: "po", refId: po._id, projectId: po.projectId, title: po.code, subtitle: [vendorName.get(String(po.vendorId)), projectName.get(String(po.projectId))].filter(Boolean).join(" · ") });
  for (const i of await InvoiceModel.find().select("code projectId").lean()) indexEntry({ kind: "invoice", refId: i._id, projectId: i.projectId, title: i.code, subtitle: projectName.get(String(i.projectId)) ?? "" });
}

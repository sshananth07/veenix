import type { CreditNoteDto, InvoiceDto, PaymentMilestoneDto, ProjectCore, VendorDto } from "@veenix/shared";
import { allocate, invoicePaid, quotationTotals } from "@veenix/shared";
import { plain } from "../common/plain";
import { validationUrl } from "../einvoice/myinvois";
import { loadOrg, type Org } from "../orgs/org.model";
import { UserModel } from "../users/user.model";
import { VendorModel } from "../vendors/vendor.model";
import { RfqModel } from "../procurement/rfq.model";
import { PurchaseOrderModel } from "../procurement/purchase-order.model";
import { QuotationModel } from "../quotations/quotation.model";
import { VariationOrderModel } from "../variations/variation-order.model";
import { InvoiceModel } from "../billing/invoice.model";
import { CreditNoteModel } from "../billing/credit-note.model";
import { FileModel } from "../files/file.model";

type Lean = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function toCreditNoteDto(c: Lean): CreditNoteDto {
  return {
    id: String(c._id), code: c.code, issuedAt: c.issuedAt, amount: c.amount, sstAmount: c.sstAmount,
    eInvoiceStatus: c.einvoice?.status ?? "NOT_SUBMITTED", eInvoiceErrors: c.einvoice?.errors?.length ? c.einvoice.errors : null,
  };
}

export function toInvoiceDto(i: Lean, creditNote: Lean | null = null): InvoiceDto {
  return {
    id: String(i._id), code: i.code, milestoneId: String(i.milestoneId), invoiceDate: i.invoiceDate, dueDate: i.dueDate,
    amount: i.amount, sstAmount: i.sstAmount, sstBps: i.sstBps, status: i.status,
    paidAmount: invoicePaid({ status: i.status, amount: i.amount, sstAmount: i.sstAmount, payments: i.payments }),
    payments: (i.payments ?? []).map((p: Lean) => ({
      id: String(p._id), amount: p.amount, receivedAt: p.receivedAt, method: p.method, reference: p.reference ?? null,
      recordedByName: p.recordedByName ?? null, reversedAt: p.reversedAt ?? null,
    })),
    eInvoiceStatus: i.einvoice?.status ?? "NOT_SUBMITTED", eInvoiceUuid: i.einvoice?.uuid ?? null, eInvoiceValidatedAt: i.einvoice?.validatedAt ?? null,
    eInvoiceUrl: i.einvoice?.status === "VALID" && i.einvoice.longId ? validationUrl(i.einvoice.environment ?? "prod", i.einvoice.uuid, i.einvoice.longId) : null,
    eInvoiceErrors: i.einvoice?.errors?.length ? i.einvoice.errors : null,
    voidedAt: i.voidedAt ?? null, voidReason: i.voidReason ?? null, creditNote: creditNote ? toCreditNoteDto(creditNote) : null,
  };
}

const byProject = <T extends Lean>(rows: T[], id: string) => rows.filter((r) => String(r.projectId) === id);
// Embedded lists come back in stored order; the screens expect seq order (as Prisma's orderBy gave them).
const bySeq = <T extends Lean>(rows: T[]) => [...rows].sort((a, b) => a.seq - b.seq);

/** Cancelled awards stay on record but out of everything that reads the live POs (package stage, costs, money owed). */
const splitCancelled = (pos: Lean[]) => ({ purchaseOrders: pos.filter((p) => p.status !== "CANCELLED"), cancelledPurchaseOrders: pos.filter((p) => p.status === "CANCELLED") });

/** The project page payload for one or many projects, with every query batched across all of them. */
export async function buildCores(projects: Lean[]): Promise<{ cores: ProjectCore[]; org: Org }> {
  const ids = projects.map((p) => p._id);
  const [rfqs, pos, quotations, vos, invoices, creditNotes, files, org] = await Promise.all([
    RfqModel.find({ projectId: { $in: ids } }).sort({ createdAt: 1 }).lean(),
    PurchaseOrderModel.find({ projectId: { $in: ids } }).sort({ issueDate: 1 }).lean(),
    QuotationModel.find({ projectId: { $in: ids } }).sort({ revision: 1 }).lean(),
    VariationOrderModel.find({ projectId: { $in: ids } }).sort({ raisedAt: 1 }).lean(),
    InvoiceModel.find({ projectId: { $in: ids } }).sort({ invoiceDate: 1 }).lean(),
    CreditNoteModel.find({ projectId: { $in: ids } }).lean(),
    FileModel.find({ projectId: { $in: ids } }).sort({ createdAt: -1 }).lean(),
    loadOrg(),
  ]);
  const vendorIds = [...pos.map((p) => p.vendorId), ...rfqs.flatMap((r) => r.quotes.map((q) => q.vendorId))];
  const userIds = projects.flatMap((p) => p.assignees.map((a: Lean) => a.userId));
  const [vendors, users] = await Promise.all([VendorModel.find({ _id: { $in: vendorIds } }).lean(), UserModel.find({ _id: { $in: userIds } }).lean()]);
  const vendorById = new Map(vendors.map((v) => [String(v._id), plain<VendorDto>(v)]));
  const userById = new Map(users.map((u) => [String(u._id), u]));
  const creditNoteById = new Map(creditNotes.map((c) => [String(c._id), c]));
  const invoiceDtos = invoices.map((i) => toInvoiceDto(i, i.creditNoteId ? creditNoteById.get(String(i.creditNoteId)) ?? null : null));
  const invoiceById = new Map(invoiceDtos.map((i) => [i.id, i]));
  const voidedFor = (milestoneId: string) => invoiceDtos.filter((i) => i.status === "VOID" && i.milestoneId === milestoneId);

  const cores = projects.map((p): ProjectCore => {
    const base = plain<Lean>(p);
    base.defectsMonths ??= 6; // projects from before the defects period existed (lean reads skip schema defaults)
    const id = base.id as string;
    for (const k of ["workItems", "bomItems", "milestones"]) if (base[k]) base[k] = bySeq(base[k]);
    const bomById = new Map((base.bomItems as Lean[]).map((b) => [b.id, b]));
    const rfqDtos = byProject(rfqs, id).map((r) => {
      const d = plain<Lean>(r);
      return { ...d, bomItem: bomById.get(d.bomItemId), quotes: d.quotes.map((q: Lean) => ({ ...q, rfqId: d.id, vendor: vendorById.get(q.vendorId) })) };
    });
    const rfqById = new Map(rfqDtos.map(({ quotes: _q, bomItem: _b, ...r }: Lean) => [r.id, r]));
    return {
      ...base,
      assignees: base.assignees.map((a: Lean) => ({ ...a, name: userById.get(a.userId)?.name ?? "", email: userById.get(a.userId)?.email ?? "" })),
      milestones: base.milestones.map(({ invoiceId, ...m }: Lean) => ({
        ...(m as PaymentMilestoneDto), projectId: id, invoice: invoiceId ? invoiceById.get(invoiceId) ?? null : null, voidedInvoices: voidedFor(m.id),
      })),
      rfqs: rfqDtos,
      ...splitCancelled(byProject(pos, id).map((po) => {
        const d = plain<Lean>(po);
        return { ...d, vendor: vendorById.get(d.vendorId), rfq: d.rfqId ? rfqById.get(d.rfqId) ?? null : null, milestones: bySeq(d.milestones).map((m: Lean) => ({ ...m, payments: m.payments ?? [], poId: d.id })) }; // older paid milestones have no payments array
      })),
      quotations: byProject(quotations, id).map((q) => {
        const d = plain<Lean>(q);
        d.lineItems = bySeq(d.lineItems);
        d.terms = bySeq(d.terms);
        const totals = quotationTotals(d.lineItems, d.sstBps, d.discount);
        return { ...d, totals, termAmounts: allocate(totals.total, d.terms) };
      }),
      variationOrders: byProject(vos, id).map((v) => {
        const d = plain<Lean>(v);
        return { ...d, bomItem: d.bomItemId ? bomById.get(d.bomItemId) ?? null : null };
      }),
      files: byProject(files, id).map((f) => plain(f)),
    } as ProjectCore;
  });
  return { cores, org };
}

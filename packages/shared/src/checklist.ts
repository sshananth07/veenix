import type { ProjectTabKey } from "./attention";
import type { ProjectCore } from "./dto";
import { OPEN_VO_STATUSES } from "./enums";
import { formatCurrency } from "./format";
import type { Sen } from "./money";

export type ChecklistItem = { key: string; text: string; tab: ProjectTabKey };
export type StageChecklist = {
  items: ChecklistItem[];
  /** Client money not yet received: what the confirm button names. */
  outstanding: Sen;
  /** The confirm button's label. */
  confirm: string;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Open money and paperwork to look at before a job is completed or cancelled (stage-rules.md). Warnings only:
 * the app, Edit project and VeenBot all show this same list and let the person go ahead.
 */
export function stageChecklist(p: ProjectCore, to: "COMPLETED" | "CANCELLED"): StageChecklist {
  const items: ChecklistItem[] = [];
  const complete = to === "COMPLETED";

  const unpaid = p.milestones.filter((m) => m.invoice && m.invoice.status !== "PAID");
  const unpaidSen = unpaid.reduce((s, m) => s + m.invoice!.amount + m.invoice!.sstAmount - m.invoice!.paidAmount, 0);
  if (unpaid.length > 0) items.push({ key: "unpaid-invoices", text: `${plural(unpaid.length, "client invoice", "client invoices")} unpaid (${formatCurrency(unpaidSen)})`, tab: "payments" });

  const notInvoiced = complete ? p.milestones.filter((m) => !m.invoice) : [];
  const notInvoicedSen = notInvoiced.reduce((s, m) => s + m.amount, 0);
  if (notInvoiced.length > 0) items.push({ key: "not-invoiced", text: `${plural(notInvoiced.length, "milestone", "milestones")} not invoiced yet (${formatCurrency(notInvoicedSen)})`, tab: "payments" });

  const openVos = p.variationOrders.filter((v) => OPEN_VO_STATUSES.includes(v.status));
  if (openVos.length > 0) items.push({ key: "open-vos", text: `${plural(openVos.length, "variation order", "variation orders")} not signed`, tab: "variations" });

  const vendorOwed = p.purchaseOrders.filter((po) => po.status !== "CANCELLED").flatMap((po) => po.milestones).filter((m) => m.status !== "PAID");
  const vendorOwedSen = vendorOwed.reduce((s, m) => s + m.amount - (m.paidAmount ?? 0), 0);
  if (vendorOwed.length > 0) items.push({ key: "vendor-owed", text: `${plural(vendorOwed.length, "vendor milestone", "vendor milestones")} unpaid (${formatCurrency(vendorOwedSen)})`, tab: "vendors" });

  const awardedRfqs = new Set(p.purchaseOrders.filter((po) => po.status !== "CANCELLED").map((po) => po.rfqId));
  const openRfqs = p.rfqs.filter((r) => !awardedRfqs.has(r.id));
  if (openRfqs.length > 0) items.push({ key: "open-rfqs", text: `${plural(openRfqs.length, "RFQ", "RFQs")} still open`, tab: "vendors" });

  if (!complete) {
    const pos = p.purchaseOrders.filter((po) => po.status !== "CANCELLED").length;
    const invoices = p.milestones.filter((m) => m.invoice).length;
    if (pos + invoices > 0) {
      const parts = [pos > 0 && plural(pos, "purchase order", "purchase orders"), invoices > 0 && plural(invoices, "client invoice", "client invoices")].filter(Boolean);
      items.push({ key: "issued", text: `${parts.join(" and ")} issued. Cancel or credit them separately.`, tab: pos > 0 ? "vendors" : "payments" });
    }
  }

  if (complete && !p.quotations.some((q) => q.status === "ACCEPTED")) items.push({ key: "no-quotation", text: "No signed quotation", tab: "quotation" });

  const outstanding = unpaidSen + notInvoicedSen;
  const verb = complete ? "Complete" : "Cancel";
  return { items, outstanding, confirm: outstanding > 0 ? `${verb} with ${formatCurrency(outstanding)} unpaid` : items.length > 0 ? `${verb} anyway` : complete ? "Complete job" : "Cancel job" };
}

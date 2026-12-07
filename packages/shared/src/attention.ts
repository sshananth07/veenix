import type { ProjectCore } from "./dto";
import type { Blocker } from "./bom";
import { getPackages } from "./procurement";
import { formatCurrency, formatDate } from "./format";
import { quotationExpired } from "./quotation";
import { mytStartOfDay, toDateInput } from "./time";
import { OPEN_VO_STATUSES } from "./enums";

export type ProjectTabKey = "overview" | "bom" | "vendors" | "quotation" | "variations" | "payments" | "files";

export type Priority = "high" | "medium" | "low";

export type AttentionItem = {
  priority: Priority;
  title: string;
  text: string;
  status: string;
  tab: ProjectTabKey;
  cta: string;
  /** Money owed to or by the firm. These rank above setup rows. */
  money: boolean;
};

export const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

/** Money first, then by priority. Home and the project Overview both sort this way. */
export const attentionOrder = (a: { priority: Priority; money: boolean }, b: { priority: Priority; money: boolean }) =>
  Number(b.money) - Number(a.money) || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];

// Everything on a project that is waiting for someone to act, most urgent
// first. Used by the project Overview and the Home screen.
export function getAttention(
  project: ProjectCore,
  readiness: { ready: boolean; blockers: Blocker[]; priced: number },
  now: Date = new Date()
): AttentionItem[] {
  const packages = getPackages(project);
  const count = (stage: string) => packages.filter((p) => p.stage === stage).length;
  const signed = project.quotations.find((q) => q.status === "ACCEPTED");
  const draft = project.quotations.find((q) => q.status === "DRAFT");
  const open = project.quotations.find((q) => ["SENT", "VIEWED", "QUESTIONED"].includes(q.status));
  const latest = project.quotations[project.quotations.length - 1];
  const invoicedToPay = project.purchaseOrders.flatMap((p) => p.milestones).filter((m) => m.status === "INVOICED");
  const pendingVos = project.variationOrders.filter((v) => OPEN_VO_STATUSES.includes(v.status));
  const items: (Omit<AttentionItem, "money"> & { money?: boolean })[] = [];

  if (!signed && !latest && !readiness.ready && readiness.priced === 0) {
    items.push({
      priority: "low",
      title: "Not priced yet",
      text: "Add the work and what it costs on Work & BOM, then build the quotation.",
      status: "Not priced",
      tab: readiness.blockers[0]?.tab ?? "bom",
      cta: "Add work",
    });
  } else if (!signed && !readiness.ready && readiness.blockers.length > 0) {
    const n = readiness.blockers.length;
    items.push({
      priority: "medium",
      title: "Quotation is blocked",
      text: `${n} ${n === 1 ? "thing is" : "things are"} blocking the quotation: ${readiness.blockers[0].message}`,
      status: "Blocked",
      tab: readiness.blockers[0].tab,
      cta: "Fix now",
    });
  }
  if (count("COMPARE") > 0)
    items.push({
      priority: "medium",
      title: "Vendor quotes to compare",
      text: `${count("COMPARE")} ${count("COMPARE") === 1 ? "package has" : "packages have"} vendor quotes ready to accept`,
      status: "Ready to accept",
      tab: "vendors",
      cta: "Compare quotes",
    });
  if (count("REQUEST") > 0)
    items.push({
      priority: "low",
      title: "RFQ needed",
      text: `${count("REQUEST")} outsourced ${count("REQUEST") === 1 ? "package still needs" : "packages still need"} an RFQ`,
      status: "To do",
      tab: "vendors",
      cta: "Request quotes",
    });
  if (invoicedToPay.length > 0)
    items.push({
      priority: "high",
      title: "Vendor invoice to pay",
      text: `${invoicedToPay.length} vendor ${invoicedToPay.length === 1 ? "invoice is" : "invoices are"} ready to pay (${formatCurrency(invoicedToPay.reduce((s, m) => s + m.amount - (m.paidAmount ?? 0), 0))} owed)`,
      status: "Ready to pay",
      tab: "vendors",
      cta: "Record payment",
      money: true,
    });
  if (readiness.ready && !latest)
    items.push({ priority: "low", title: "Create the quotation", text: "Everything is priced. The quotation can be created.", status: "Ready", tab: "quotation", cta: "Create quotation" });
  const draftTermsOk = draft ? draft.terms.reduce((s, t) => s + t.pct, 0) === 100 : false;
  if (draft && readiness.ready && !draftTermsOk)
    items.push({ priority: "medium", title: "Payment terms missing", text: `Quotation Rev ${draft.revision} needs payment terms before it can be sent`, status: "Needs terms", tab: "quotation", cta: "Set payment terms" });
  else if (draft && readiness.ready)
    items.push({ priority: "low", title: "Quotation ready to send", text: `Quotation Rev ${draft.revision} is drafted and ready to send`, status: "Ready", tab: "quotation", cta: "Review and send" });
  if (open?.status === "QUESTIONED")
    items.push({ priority: "medium", title: "Client question to answer", text: `The client asked a question on Rev ${open.revision}. Reply to them or send a revised quotation.`, status: "Reply due", tab: "quotation", cta: "Reply" });
  else if (open && quotationExpired(open, now))
    items.push({ priority: "medium", title: "Quotation past its valid-until date", text: `Rev ${open.revision} was valid until ${formatDate(open.validUntil)}. Follow up with the client, or send a revised quotation.`, status: "Expired", tab: "quotation", cta: "Open" });
  else if (open)
    items.push({ priority: "low", title: "Quotation with client", text: `Rev ${open.revision} has been with the client since ${formatDate(open.sentAt)}`, status: "Awaiting client", tab: "quotation", cta: "Open" });
  if (signed && project.milestones.length === 0)
    items.push({ priority: "high", title: "Set up payment schedule", text: "The quotation is signed. Set up the client payment schedule.", status: "To do", tab: "payments", cta: "Set up schedule" });
  for (const m of project.milestones) {
    if (m.retention && m.dueDate && !m.invoice && toDateInput(m.dueDate) <= toDateInput(now))
      items.push({ priority: "high", title: "Retention due", text: `The defects period has ended. "${m.name}" (${formatCurrency(m.amount)}) fell due on ${formatDate(m.dueDate)}. Raise its invoice.`, status: "Due", tab: "payments", cta: "Raise invoice", money: true });
    else if (m.status === "AWAITING_PAYMENT" && !m.invoice)
      items.push({ priority: "high", title: "Invoice due", text: `"${m.name}" is due. Raise its invoice.`, status: "Due", tab: "payments", cta: "Raise invoice", money: true });
    if (m.status === "AWAITING_PAYMENT" && m.invoice) {
      const owed = formatCurrency(m.amount - (m.paidAmount ?? 0));
      if (m.invoice.dueDate && new Date(m.invoice.dueDate) < mytStartOfDay(now))
        items.push({ priority: "high", title: "Invoice overdue", text: `${m.invoice.code} was due on ${formatDate(m.invoice.dueDate)}. ${owed} is still to come from the client.`, status: "Overdue", tab: "payments", cta: "Chase payment", money: true });
      else
        items.push({ priority: "medium", title: "Payment outstanding", text: `${m.invoice.code} has ${owed} still to come from the client`, status: "Awaiting client", tab: "payments", cta: "Open", money: true });
    }
  }
  if (pendingVos.length > 0)
    items.push({ priority: "low", title: "Variation order unsigned", text: `${pendingVos.length} variation ${pendingVos.length === 1 ? "order is" : "orders are"} not signed yet`, status: "Awaiting client", tab: "variations", cta: "Open" });

  return items.map((i) => ({ ...i, money: i.money ?? false })).sort(attentionOrder);
}

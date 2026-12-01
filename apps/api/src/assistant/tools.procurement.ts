import { Types } from "mongoose";
import { z } from "zod";
import {
  acceptQuoteInput, allocate, bomItemInput, formatDate, formatMoney2, formatNumber, lineTotal, PERFORMED_BY, poTermsInput, quoteInput, requestQuotesInput,
  vendorPaymentInput, normalizeUnit, withMarkup, WORK_UNIT_GROUPS, WORK_UNITS, type AssistantCardInput,
} from "@veenix/shared";
import { audit } from "../audit/audit";
import { notFound, rule } from "../common/errors";
import { loadOrg } from "../orgs/org.model";
import { assertCanAccept, assertCanPay, assertTermsEditable, poWithMilestone, ProcurementService, rfqWithQuote } from "../procurement/procurement.service";
import { PurchaseOrderModel } from "../procurement/purchase-order.model";
import { RfqModel } from "../procurement/rfq.model";
import { BomService } from "../projects/bom.service";
import { loadProject, loadProjectBy } from "../projects/project.model";
import { VendorModel } from "../vendors/vendor.model";
import { defineApprovalAction, type Card } from "./pending";
import { cardLine, defineTool } from "./tools";

const procurement = new ProcurementService();
const bom = new BomService();

const id = z.string().regex(/^[a-f\d]{24}$/i, "Use an id from a tool result");
const days = z.int().min(0).max(3650).nullable();

defineTool({
  name: "record_vendor_quote",
  description:
    "Record the price a vendor quoted for a package. quoteId is the invited vendor's quote row from get_project. If the vendor isn't invited on that package, ask the user instead of picking another row. A second figure from the same vendor is kept as a revision.",
  input: z.strictObject({
    quoteId: id,
    quotedPriceSen: z.int().positive(),
    leadTimeDays: days,
    warrantyMonths: days,
    notes: z.string().trim().max(4000).nullable(),
  }),
  permission: "procurement:write",
  level: "apply",
  run: async ({ quoteId, quotedPriceSen, leadTimeDays, warrantyMonths, notes }) => {
    const qid = new Types.ObjectId(quoteId);
    const found = await quoteRow(quoteId);
    if (!found) throw notFound("Quote");
    const { rfq, row } = found;
    // Unstated lead time and warranty are 0, the existing "not given" default.
    const body = quoteInput.parse({ quotedPrice: quotedPriceSen, leadTimeDays: leadTimeDays ?? 0, warrantyMonths: warrantyMonths ?? 0, notes });
    const vendor = (await VendorModel.findById(row.vendorId).select("name").lean())?.name ?? "the vendor";
    const price = formatMoney2(quotedPriceSen);

    if (row.receivedAt) {
      await procurement.reviseQuote(qid, body);
      // A revision has no undo: the earlier offer is in the quote's history.
      return { content: `Recorded ${vendor}'s revised quote of ${price}; the earlier offer is kept in its history. To change it, open /projects/${rfq.projectId}?tab=vendors.` };
    }
    await procurement.quoteReceived(qid, body);
    const saved = (await RfqModel.findOne({ "quotes._id": qid }).lean())!.quotes.find((q) => q._id.equals(qid))!;
    // What undo expects to find: anything different means someone changed it since.
    const expected = {
      receivedAt: saved.receivedAt!.toISOString(), quotedPrice: saved.quotedPrice, leadTimeDays: saved.leadTimeDays, warrantyMonths: saved.warrantyMonths,
      notes: saved.notes ?? null, attachmentPath: saved.attachmentPath ?? null,
    };
    return { content: `Recorded ${vendor}'s quote of ${price}.`, undo: { quoteId, expected } };
  },
  undo: async (data) => {
    const { quoteId, expected } = data as { quoteId: string; expected: { receivedAt: string; quotedPrice: number; leadTimeDays: number; warrantyMonths: number; notes: string | null; attachmentPath: string | null } };
    await procurement.clearReceivedQuote(new Types.ObjectId(quoteId), { ...expected, receivedAt: new Date(expected.receivedAt) });
  },
  // A revision can't be undone, so it waits for a tap.
  needsApproval: async ({ quoteId }) => !!(await quoteRow(quoteId))?.row.receivedAt,
  describe: async ({ quoteId, quotedPriceSen, leadTimeDays, warrantyMonths, notes }) => {
    const found = await quoteRow(quoteId);
    const vendor = found ? ((await VendorModel.findById(found.row.vendorId).select("name").lean())?.name ?? "The vendor") : "A quote you can't see";
    return {
      title: found?.row.receivedAt ? "Record a revised vendor quote" : "Record a vendor quote",
      lines: [
        { label: "Vendor", value: vendor }, { label: "Price", value: formatMoney2(quotedPriceSen) },
        ...cardLine("Lead time", leadTimeDays ? `${leadTimeDays} days` : null), ...cardLine("Warranty", warrantyMonths ? `${warrantyMonths} months` : null), ...cardLine("Notes", notes),
      ],
    };
  },
});

async function quoteRow(quoteId: string) {
  const rfq = await RfqModel.findOne({ "quotes._id": quoteId }).lean();
  const row = rfq?.quotes.find((q) => q._id.equals(quoteId));
  return rfq && row ? { rfq, row } : null;
}

// ---- Budget lines ----

// Bare lengths could mean area or length run, so they're asked, not guessed.
const AMBIGUOUS_UNITS = ["ft", "feet", "foot", "m", "metre", "metres", "meter", "meters"];
/** The unit as stored: a known unit normalized ("sqft" → "sq ft"), any other kept as said. Null when ambiguous or too long. */
export function lineUnit(raw: string): string | null {
  const t = raw.trim();
  return normalizeUnit(t) ?? (AMBIGUOUS_UNITS.includes(t.toLowerCase()) || t.length > 20 ? null : t);
}

// Each line carries only what the user said; the rest is null and becomes a card field, as in the app's budget item form.
const budgetInput = z.strictObject({
  projectId: id,
  lines: z.array(z.strictObject({
    workItemName: z.string().trim().min(1).max(120).nullable(),
    workPackage: z.string().trim().min(1).max(200).nullable(),
    qty: z.number().positive().nullable(),
    unit: z.string().trim().min(1).max(30).nullable(),
    totalSen: z.int().positive().nullable(),
    unitCostSen: z.int().positive().nullable(),
    performedBy: z.enum(PERFORMED_BY).nullable(),
  })).min(1).max(30),
});
type BudgetInput = z.infer<typeof budgetInput>;
type BudgetLine = BudgetInput["lines"][number];

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const FIELD_BUDGET = 4; // past 4 required fields a card sends the user to the full form instead (EXPERIENCE.md)
const UNIT_LABELS = WORK_UNITS.map((u) => `${WORK_UNIT_GROUPS.find((g) => g.units.some((x) => x.value === u))!.label} (${u})`);

/** A line's facts so far: units checked, lump sums fixed at 1, and a unit cost from the stated rate or the stated total. */
function lineFacts(l: BudgetLine) {
  const unit = l.unit ? lineUnit(l.unit) : null;
  const qty = unit === "lot" ? 1 : l.qty;
  // Never split a total across lines: each line's own total becomes its own unit cost.
  const unitCost = l.unitCostSen ?? (l.totalSen != null && qty ? Math.round(l.totalSen / qty) : null);
  return { ...l, unit, qty, unitCost, performedBy: l.performedBy ?? "OUTSOURCED" }; // the app form's default
}

/** For apply, once the card has every field. Approval refuses a card with anything missing, so this only guards. */
function pricedLines(input: BudgetInput) {
  return input.lines.map((l) => {
    const f = lineFacts(l);
    if (!f.workItemName || !f.workPackage || !f.unit || f.qty == null || f.unitCost == null) throw rule("Fill in every line before approving");
    return { ...f, workItemName: f.workItemName, workPackage: f.workPackage, unit: f.unit, qty: f.qty, unitCost: f.unitCost };
  });
}

defineApprovalAction({
  name: "budget_lines",
  description:
    "Propose budget (BOM) lines for a project. Propose with what the user said, without asking first: anything missing (work item, job name, quantity, unit, rate) is null and the card asks for it. " +
    "Use only figures the user stated: totalSen for a stated total, unitCostSen for a stated rate per unit, otherwise both null. Never split one total across several lines. " +
    "Amounts are cost in sen; the card shows the client price after markup. workItemName is an existing work item, or a new one the user named. unit as the user said it. performedBy null unless they said in-house or outsourced.",
  input: budgetInput,
  permission: "bom:write",
  deferred: false,
  validate: async (input) => {
    const [project, org] = await Promise.all([loadProject(input.projectId), loadOrg()]);
    const items = project.workItems.map((w) => w.name);
    const inputs: AssistantCardInput[] = [];
    const card: Card = { title: `Add budget lines to ${project.name}`, lines: [], changes: [], missing: [], inputs, link: `/projects/${input.projectId}?tab=bom` };
    input.lines.forEach((l, i) => {
      const f = lineFacts(l);
      const name = f.workPackage ?? `Line ${i + 1}`;
      const ask = (field: AssistantCardInput, missing = field.label) => {
        inputs.push({ ...field, key: `lines.${i}.${field.key}` });
        card.missing.push(missing);
      };
      if (!f.workItemName) {
        ask(items.length
          ? { key: "workItemName", label: `${name}: work item`, kind: "choice", options: items }
          : { key: "workItemName", label: `${name}: work item`, kind: "text", hint: "e.g. Kitchen" });
      }
      if (!f.workPackage) ask({ key: "workPackage", label: `Line ${i + 1}: job name`, kind: "text", hint: "e.g. Kitchen cabinets" });
      if (!f.unit) {
        const said = l.unit ? `"${l.unit}" could be length or area; ` : "";
        ask({ key: "unit", label: `${name}: measured in`, kind: "choice", options: WORK_UNITS, optionLabels: UNIT_LABELS }, `${name}: measured in (${said}one of ${WORK_UNITS.join(", ")})`);
      }
      if (f.qty == null) ask({ key: "qty", label: `${name}: quantity`, kind: "number" });
      if (f.unitCost == null && f.totalSen == null) ask({ key: "unitCostSen", label: `${name}: budget rate per ${f.unit ?? "unit"}`, kind: "money" });

      const existing = f.workItemName ? project.workItems.find((w) => sameName(w.name, f.workItemName!)) : null;
      const where = !f.workItemName ? null : existing ? existing.name : `${f.workItemName} (new work item)`;
      const self = f.performedBy === "SELF" ? ", done in-house" : "";
      if (where && f.unit && f.qty != null && f.unitCost != null) {
        const cost = lineTotal(f.qty, f.unitCost);
        const stated = f.totalSen != null && f.totalSen !== cost ? ` (stated ${formatMoney2(f.totalSen)})` : "";
        card.lines.push({
          label: `${i + 1}. ${name}`,
          value: `${where}: ${formatNumber(f.qty)} ${f.unit} × ${formatMoney2(f.unitCost)} = ${formatMoney2(cost)} cost${stated}, ${formatMoney2(withMarkup(cost, org.defaultMarkupPct))} to the client (${org.defaultMarkupPct}% markup)${self}`,
        });
        return;
      }
      // What the user already said, so only the gaps are typed.
      const known = [
        where,
        f.qty != null && `${formatNumber(f.qty)} ${f.unit ?? l.unit ?? ""}`.trim(),
        f.qty == null && f.unit && `in ${f.unit}`,
        l.unitCostSen != null && `${formatMoney2(l.unitCostSen)} per ${f.unit ?? "unit"}`,
        l.totalSen != null && `${formatMoney2(l.totalSen)} total`,
      ].filter(Boolean);
      card.lines.push({ label: `${i + 1}. ${name}`, value: known.length ? `${known.join(", ")}${self} (from your message)` : "To fill in" });
    });
    // Too much for a card: it lists what's needed, and the user finishes in the app's form.
    if (inputs.length > FIELD_BUDGET) inputs.length = 0;
    return card;
  },
  apply: async (input) => {
    const projectId = new Types.ObjectId(input.projectId);
    const workItemId = async (name: string) => (await loadProject(projectId)).workItems.find((w) => sameName(w.name, name))?._id;
    const lines = pricedLines(input);
    for (const l of lines) {
      if (!(await workItemId(l.workItemName))) await bom.createWorkItem(projectId, { name: l.workItemName, description: null });
      await bom.saveBomItem(projectId, null, bomItemInput.parse({
        workItemId: String(await workItemId(l.workItemName)), workPackage: l.workPackage, description: null,
        unit: l.unit, qty: l.qty, unitCost: l.unitCost, performedBy: l.performedBy,
      }));
    }
    await audit("assistant.budget_lines_applied", "project", projectId, { lines: lines.length }, projectId);
    return { lines: lines.length };
  },
});

// ---- Accepting a quote and paying a vendor ----

const vendorName = async (vendorId: Types.ObjectId) => (await VendorModel.findById(vendorId).select("name").lean())?.name ?? "Unknown vendor";
const terms = z.array(z.strictObject({ label: z.string().trim().min(1).max(120), pct: z.int().min(1).max(100) })).min(1).max(20);
const termsText = (amount: number, rows: { label: string; pct: number }[]) => {
  const amounts = allocate(amount, rows);
  return rows.map((t, i) => `${t.label} ${t.pct}% (${formatMoney2(amounts[i])})`).join(", ");
};

defineApprovalAction({
  name: "accept_quote",
  description:
    "Accept a vendor's received quote, which creates the purchase order. terms are the vendor payment terms the user stated, totalling 100%; null if not stated, and the user fills them in on the card.",
  input: z.strictObject({ quoteId: id, terms: terms.nullable(), deliveryBy: z.iso.date().nullable(), remarks: z.string().trim().max(2000).nullable() }),
  permission: "procurement:write",
  deferred: false,
  validate: async ({ quoteId, terms, deliveryBy, remarks }) => {
    const { rfq, quote } = await rfqWithQuote(new Types.ObjectId(quoteId));
    await assertCanAccept(rfq._id, quote);
    if (terms) {
      const checked = acceptQuoteInput.safeParse({ terms, deliveryBy, remarks });
      if (!checked.success) throw rule(checked.error.issues[0].message);
    }
    const [vendor, project] = await Promise.all([vendorName(quote.vendorId), loadProject(rfq.projectId)]);
    const pkg = project.bomItems.find((b) => b._id.equals(rfq.bomItemId))?.workPackage ?? "the package";
    return {
      title: `Accept ${vendor}'s quote for ${pkg}`,
      lines: [
        { label: "Vendor", value: vendor },
        { label: "Package", value: `${pkg} (${project.name})` },
        { label: "Amount", value: formatMoney2(quote.quotedPrice) },
        ...(terms ? [{ label: "Terms", value: termsText(quote.quotedPrice, terms) }] : []),
        ...(deliveryBy ? [{ label: "Delivery by", value: formatDate(deliveryBy) }] : []),
        ...(remarks ? [{ label: "Remarks", value: remarks }] : []),
        { label: "Creates", value: "A purchase order to this vendor" },
      ],
      changes: [],
      missing: terms ? [] : ["Payment terms"],
      inputs: terms ? [] : [{ key: "terms", label: "Payment terms", kind: "terms" }],
      link: `/projects/${rfq.projectId}?tab=vendors`,
    };
  },
  apply: async ({ quoteId, terms, deliveryBy, remarks }) => procurement.acceptQuote(new Types.ObjectId(quoteId), acceptQuoteInput.parse({ terms, deliveryBy, remarks })),
});

const paymentInput = z.strictObject({
  milestoneId: id,
  paidAmountSen: z.int().positive(),
  paidDate: z.iso.date().nullable(),
  method: z.string().trim().min(1).max(40).nullable(),
  bankRef: z.string().trim().max(80).nullable(),
});

defineApprovalAction({
  name: "vendor_payment",
  description: "Record a payment made to a vendor against an invoiced PO payment milestone (milestoneId from get_project). Use the amount the user stated.",
  input: paymentInput,
  permission: "vendor_payment:write",
  deferred: false,
  validate: async ({ milestoneId, paidAmountSen, paidDate, method, bankRef }) => {
    const { po, milestone } = await poWithMilestone(new Types.ObjectId(milestoneId));
    assertCanPay(milestone, paidAmountSen);
    const vendor = await vendorName(po.vendorId);
    return {
      title: `Record a payment to ${vendor}`,
      lines: [
        { label: "PO", value: `${po.code} · ${po.description}` },
        { label: "Milestone", value: `${milestone.label} (${formatMoney2(milestone.amount)}${milestone.paidAmount ? `, ${formatMoney2(milestone.amount - milestone.paidAmount)} still owed` : ""})` },
        { label: "Paying", value: formatMoney2(paidAmountSen) },
        { label: "Paid on", value: paidDate ? formatDate(paidDate) : "Today" },
        { label: "Method", value: method ?? "Bank Transfer" },
        ...(bankRef ? [{ label: "Bank ref", value: bankRef }] : []),
      ],
      changes: [],
      missing: [],
      link: `/projects/${po.projectId}?tab=vendors`,
    };
  },
  apply: async ({ milestoneId, paidAmountSen, paidDate, method, bankRef }) => {
    await procurement.recordPayment(new Types.ObjectId(milestoneId), vendorPaymentInput.parse({ paidAmount: paidAmountSen, paidDate, method: method ?? undefined, bankRef, paidFrom: null }));
    return { paid: paidAmountSen };
  },
});

// ---- Action catalogue: procurement entries, found through tool search ----

defineApprovalAction({
  name: "set_po_terms",
  description: "Change a purchase order's vendor payment terms (poId from get_project). Give the full new list, totalling 100%.",
  input: z.strictObject({ poId: id, terms }),
  permission: "procurement:write",
  validate: async ({ poId, terms }) => {
    const po = await PurchaseOrderModel.findById(poId).lean();
    if (!po) throw notFound("Purchase order");
    assertTermsEditable(po);
    const checked = poTermsInput.safeParse({ terms });
    if (!checked.success) throw rule(checked.error.issues[0].message);
    return {
      title: `Change ${po.code}'s payment terms`,
      lines: [{ label: "PO", value: `${po.code} · ${po.description} · ${await vendorName(po.vendorId)} · ${formatMoney2(po.amount)}` }],
      changes: [{ label: "Payment terms", before: po.milestones.map((m) => `${m.label} ${m.pct}% (${formatMoney2(m.amount)})`).join(", ") || "None", after: termsText(po.amount, terms) }],
      missing: [],
      link: `/projects/${po.projectId}?tab=vendors`,
    };
  },
  apply: async ({ poId, terms }) => {
    await procurement.setPoTerms(new Types.ObjectId(poId), poTermsInput.parse({ terms }));
    return { terms: terms.length };
  },
});

defineApprovalAction({
  name: "request_quotes",
  description: "Ask vendors to quote a procurement package (bomItemId from get_project, vendor ids from search_records).",
  input: z.strictObject({ bomItemId: id, vendorIds: z.array(id).min(1).max(20), respondBy: z.iso.date().nullable(), note: z.string().trim().max(1000).nullable() }),
  permission: "procurement:write",
  validate: async ({ bomItemId, vendorIds, respondBy, note }) => {
    const project = await loadProjectBy({ "bomItems._id": new Types.ObjectId(bomItemId) }, "Package");
    const pkg = project.bomItems.find((b) => b._id.equals(bomItemId))!;
    const rfq = await RfqModel.findOne({ bomItemId }).lean();
    const ids = [...(rfq?.quotes.map((q) => q.vendorId) ?? []), ...vendorIds.map((v) => new Types.ObjectId(v))];
    const vendors = await VendorModel.find({ _id: { $in: ids } }).select("name active").lean();
    if (vendorIds.some((v) => !vendors.some((x) => x._id.equals(v) && x.active))) throw rule("Pick active vendors from your list");
    const names = (list: Types.ObjectId[]) => [...new Set(list.map((v) => vendors.find((x) => x._id.equals(v))?.name ?? "Unknown vendor"))].join(", ") || "Nobody";
    const invited = rfq?.quotes.map((q) => q.vendorId) ?? [];
    return {
      title: `Ask for quotes on ${pkg.workPackage}`,
      lines: [
        { label: "Package", value: `${pkg.workPackage} (${project.name})` },
        ...(respondBy ? [{ label: "Respond by", value: formatDate(respondBy) }] : []),
        ...(note ? [{ label: "Note", value: note }] : []),
      ],
      changes: [{ label: "Invited", before: names(invited), after: names([...invited, ...vendorIds.map((v) => new Types.ObjectId(v))]) }],
      missing: [],
      link: `/projects/${project._id}?tab=vendors`,
    };
  },
  apply: async ({ bomItemId, vendorIds, respondBy, note }) => {
    await procurement.requestQuotes(new Types.ObjectId(bomItemId), requestQuotesInput.parse({ vendorIds, respondBy, note }));
    return { invited: vendorIds.length };
  },
});

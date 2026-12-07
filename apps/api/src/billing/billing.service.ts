import { Injectable } from "@nestjs/common";
import { Types } from "mongoose";
import { addDays, addMonths, formatMoney2, invoicePaid, quotationTotals, splitSstInclusive, toDateInput, type ClientPaymentMethod } from "@veenix/shared";
import { ctx } from "../common/context";
import { findSub } from "../common/fields";
import { notFound, rule } from "../common/errors";
import { tx } from "../common/tx";
import { enqueue } from "../jobs/jobs";
import { requestSubmission } from "../einvoice/einvoice.jobs";
import { einvoiceSecrets, einvoiceSettings } from "../einvoice/einvoice.settings";
import { cancelDocument, token } from "../einvoice/myinvois";
import { audit } from "../audit/audit";
import { nextCode } from "../counters/counters";
import { changed } from "../live/live";
import { indexEntry } from "../search/search";
import { loadOrg } from "../orgs/org.model";
import { loadProject, loadProjectBy } from "../projects/project.model";
import { QuotationModel } from "../quotations/quotation.model";
import { UserModel } from "../users/user.model";
import { InvoiceModel } from "./invoice.model";
import { CreditNoteModel } from "./credit-note.model";
import { applySchedule } from "./schedule";

type Id = Types.ObjectId;
const INVOICE_DUE_DAYS = 7;
// LHDN lets the issuer cancel a validated e-invoice for 72 hours; after that only a credit note reverses it.
const EINVOICE_CANCEL_MS = 72 * 3_600_000;
type Invoice = NonNullable<Awaited<ReturnType<typeof loadInvoice>>>;

/** The rate a project's milestones are invoiced at: the signed quotation's. Milestones from before quotations stored a rate fall back to the firm's. */
export async function contractSstBps(projectId: Id) {
  const signed = await QuotationModel.findOne({ projectId, status: "ACCEPTED" }).select("sstBps").lean();
  return signed?.sstBps ?? (await loadOrg()).sstBps;
}

async function loadInvoice(id: Id) {
  const invoice = await InvoiceModel.findById(id);
  if (!invoice) throw notFound("Invoice");
  return invoice;
}

/** Brings the invoice status and its milestone in line with the payments recorded. */
async function settle(invoice: Invoice) {
  const total = invoice.amount + invoice.sstAmount;
  const paid = invoicePaid(invoice);
  invoice.status = paid >= total ? "PAID" : paid > 0 ? "PARTIALLY_PAID" : "ISSUED";
  await invoice.save();
  const project = await loadProject(invoice.projectId);
  findSub(project.milestones, invoice.milestoneId)?.set({ status: paid >= total ? "PAID" : "AWAITING_PAYMENT", paidAmount: paid });
  await project.save();
  changed({ kind: "project", projectId: String(invoice.projectId) });
}

@Injectable()
export class BillingService {
  /** Fallback for a signed quotation without payment terms: the schedule is typed in against the signed total. */
  async createSchedule(projectId: Id, input: { terms: { name: string; trigger: string; pct: number }[] }) {
    await tx(async () => {
      const project = await loadProject(projectId);
      if (project.milestones.length > 0) throw rule("Payment milestones already exist for this project");
      const signed = await QuotationModel.findOne({ projectId, status: "ACCEPTED" });
      if (!signed) throw rule("Payment milestones are set up once the client has signed a quotation");
      const total = quotationTotals(signed.lineItems, signed.sstBps, signed.discount).total;
      signed.set("terms", input.terms.map((t, i) => ({ seq: i + 1, ...t })));
      await signed.save();
      applySchedule(project, input.terms, total);
      await project.save();
      await audit("schedule.created", "project", project._id, { total }, project._id);
      changed({ kind: "project", projectId: String(projectId) });
    });
  }

  /** One invoice per milestone. The milestone amount includes SST; the invoice shows it split out. */
  async generateInvoice(milestoneId: Id) {
    return tx(async () => {
      const project = await loadProjectBy({ "milestones._id": milestoneId }, "Payment milestone");
      const projectId = project._id;
      const milestone = findSub(project.milestones, milestoneId)!;
      if (milestone.invoiceId) return { invoiceId: String(milestone.invoiceId) };
      if (milestone.status === "HELD") throw rule("This milestone is on hold, so it can't be invoiced yet");

      const sstBps = await contractSstBps(projectId);
      const { exSst, sst } = splitSstInclusive(milestone.amount, sstBps);
      const now = new Date();
      const [invoice] = await InvoiceModel.create([{
        code: await nextCode("INV"), projectId, milestoneId, invoiceDate: now, dueDate: addDays(now, INVOICE_DUE_DAYS),
        amount: exSst, sstAmount: sst, sstBps, status: "ISSUED",
      }]);
      milestone.set({ invoiceId: invoice._id, status: "AWAITING_PAYMENT" });
      await project.save();
      indexEntry({ kind: "invoice", refId: invoice._id, projectId, title: invoice.code, subtitle: project.name });
      await audit("invoice.generated", "invoice", invoice._id, { amount: milestone.amount }, projectId);
      await enqueue("document.snapshot", { type: "invoice", id: String(invoice._id) });
      await requestSubmission(invoice._id);
      changed({ kind: "project", projectId: String(projectId) });
      return { invoiceId: String(invoice._id) };
    });
  }

  /** Marks a milestone as the retention held for the defects period (or not). Dated from the handover once there is one. */
  async setRetention(milestoneId: Id, input: { retention: boolean }) {
    const project = await loadProjectBy({ "milestones._id": milestoneId }, "Payment milestone");
    const milestone = findSub(project.milestones, milestoneId)!;
    milestone.set({ retention: input.retention, dueDate: input.retention && project.handoverAt ? addMonths(project.handoverAt, project.defectsMonths) : null });
    await project.save();
    await audit("milestone.retention", "project", project._id, { milestoneId: String(milestoneId), retention: input.retention }, project._id);
    changed({ kind: "project", projectId: String(project._id) });
  }

  /** Records money received against an invoice: the whole balance or part of it. */
  async recordPayment(invoiceId: Id, input: { amount: number; receivedAt: Date; method: ClientPaymentMethod; reference: string | null }) {
    await tx(async () => {
      const invoice = await loadInvoice(invoiceId);
      if (invoice.status === "VOID") throw rule(`${invoice.code} is void, so it can't take payments`);
      const balance = invoice.amount + invoice.sstAmount - invoicePaid(invoice);
      if (balance <= 0) throw rule("This invoice is already paid in full");
      if (input.amount > balance) throw rule(`That's more than the ${formatMoney2(balance)} still owed on this invoice`);
      if (toDateInput(input.receivedAt) > toDateInput(new Date())) throw rule("The payment date can't be in the future");
      const { userId } = ctx();
      const recordedByName = userId ? ((await UserModel.findById(userId).select("name").lean())?.name ?? null) : null;
      invoice.payments.push({ ...input, recordedBy: userId, recordedByName });
      await settle(invoice);
      await audit("invoice.payment_recorded", "invoice", invoice._id, { amount: input.amount, method: input.method, reference: input.reference }, invoice.projectId);
    });
  }

  /** Undoes a payment recorded by mistake (or one that bounced). The row stays, marked reversed. */
  async reversePayment(invoiceId: Id, paymentId: Id) {
    await tx(async () => {
      const invoice = await loadInvoice(invoiceId);
      const payment = findSub(invoice.payments, paymentId);
      if (!payment) throw notFound("Payment");
      if (payment.reversedAt) throw rule("This payment is already reversed");
      payment.set({ reversedAt: new Date(), reversedBy: ctx().userId });
      await settle(invoice);
      await audit("invoice.payment_reversed", "invoice", invoice._id, { paymentId: String(paymentId), amount: payment.amount }, invoice.projectId);
    });
  }

  /**
   * Voids a wrong invoice and frees its milestone to be invoiced again. Both stay on record.
   * A validated e-invoice under 72 hours old is cancelled on MyInvois; an older one gets a credit-note
   * e-invoice that names the original. Without a validated e-invoice the credit note stays in Veenix.
   */
  async voidInvoice(invoiceId: Id, input: { reason: string }) {
    const invoice = await loadInvoice(invoiceId);
    if (invoice.status === "VOID") throw rule(`${invoice.code} is already void`);
    if (invoicePaid(invoice) > 0) throw rule(`Reverse the payments recorded on ${invoice.code} before voiding it`);
    const e = invoice.einvoice;
    if (e.status === "SUBMITTED") throw rule(`LHDN is still validating ${invoice.code}. Try again once it's validated.`);
    const validated = e.status === "VALID";
    const settings = validated ? await einvoiceSettings() : null;
    if (validated && !settings?.enabled) throw rule(`${invoice.code} is a validated e-invoice. Turn on e-invoicing in Settings first, so LHDN's copy is reversed too.`);
    const cancel = validated && !!e.validatedAt && Date.now() - e.validatedAt.getTime() < EINVOICE_CANCEL_MS;

    if (cancel) {
      // Outside the transaction: LHDN's answer decides whether anything changes here.
      // ponytail: if the save below then fails, a retry asks LHDN to cancel twice and is refused; mark it void by hand if that ever happens.
      const s = { ...settings!, environment: (e.environment as "preprod" | "prod" | null) ?? settings!.environment };
      try {
        await cancelDocument(s, await token(s, await einvoiceSecrets()), e.uuid!, input.reason);
      } catch (err) {
        throw rule(`MyInvois didn't cancel ${invoice.code}: ${(err as Error).message.slice(0, 200)}`);
      }
    }

    return tx(async () => {
      const inv = await loadInvoice(invoiceId);
      if (inv.status === "VOID") throw rule(`${inv.code} is already void`);
      const now = new Date();
      const creditNote = cancel ? null : (await CreditNoteModel.create([{
        code: await nextCode("CN"), projectId: inv.projectId, milestoneId: inv.milestoneId, invoiceId: inv._id, reason: input.reason, issuedAt: now,
        amount: inv.amount, sstAmount: inv.sstAmount, sstBps: inv.sstBps,
      }]))[0];
      inv.set({ status: "VOID", voidedAt: now, voidReason: input.reason, voidedBy: ctx().userId, creditNoteId: creditNote?._id ?? null });
      if (cancel) inv.set("einvoice", { ...inv.toObject().einvoice, status: "CANCELLED" });
      await inv.save();

      const project = await loadProject(inv.projectId);
      findSub(project.milestones, inv.milestoneId)?.set({ invoiceId: null, status: "AWAITING_PAYMENT", paidAmount: 0 });
      await project.save();

      const einvoice = cancel ? "cancelled" : validated ? "credit_note" : "none";
      await audit("invoice.voided", "invoice", inv._id, { reason: input.reason, creditNote: creditNote?.code ?? null, einvoice }, inv.projectId);
      if (creditNote) {
        await audit("credit_note.issued", "credit_note", creditNote._id, { invoice: inv.code, amount: inv.amount + inv.sstAmount }, inv.projectId);
        await enqueue("document.snapshot", { type: "credit-note", id: String(creditNote._id) });
        if (validated) await enqueue("einvoice.submit", { creditNoteId: String(creditNote._id) });
      }
      changed({ kind: "project", projectId: String(inv.projectId) });
      return { creditNoteId: creditNote ? String(creditNote._id) : null, creditNoteCode: creditNote?.code ?? null, cancelled: cancel };
    });
  }
}

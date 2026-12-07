import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { VariationOrderModel } from "../variations/variation-order.model";
import { BillingService } from "./billing.service";
import { VariationsService } from "../variations/variations.service";
import { InvoiceModel } from "./invoice.model";
import { CreditNoteModel } from "./credit-note.model";
import { AuditModel } from "../audit/audit";
import { ProjectModel } from "../projects/project.model";
import { QuotationModel } from "../quotations/quotation.model";
import { OrgModel } from "../orgs/org.model";
import { QuotationsService } from "../quotations/quotations.service";
import { DashboardService } from "../dashboard/dashboard.service";
import { buildCores } from "../projects/core";
import { asOrg, newId } from "../../test/ctx";
import { setUser } from "../common/context";

const billing = new BillingService();
const vos = new VariationsService();
const org = newId();
const run = <T>(fn: () => Promise<T>) => asOrg(org, fn);

describe("billing and variation orders", () => {
  it("never doubles a VO or a payment, and splits SST from the milestone", async () => {
    await OrgModel.create([{ _id: org, companyName: "T", createdBy: newId() }]);
    const [p] = await run(() => ProjectModel.create([{ code: "PRJ-2026-0001", name: "Condo", clientName: "A", siteAddress: "x", contractValue: 1_080_000, milestones: [{ seq: 1, name: "Deposit", amount: 108_000, status: "AWAITING_PAYMENT" }] }]));
    await run(() => QuotationModel.create([{ code: "QT-2026-0001", revision: 1, sstBps: 800, projectId: p._id, status: "ACCEPTED" }]));

    const { id: voId } = await run(() => vos.create(p._id, { title: "Extra socket", description: "Two more points", reason: null, raisedBy: null, cost: 40_000, price: 50_000, bomItemId: null, programmeImpact: null, file: null }));
    const oid = new Types.ObjectId(voId);
    await expect(run(() => vos.accept(oid, { signedBy: null }))).rejects.toThrow("Send the variation order to the client");
    await run(() => vos.send(oid));
    await run(() => vos.accept(oid, { signedBy: "Puan Aisyah" }));
    await expect(run(() => vos.accept(oid, { signedBy: null }))).rejects.toThrow("already signed");
    expect((await run(() => VariationOrderModel.findById(oid).lean()))).toMatchObject({ amount: 54_000, cost: 40_000, signedBy: "Puan Aisyah" });
    const after = (await run(() => ProjectModel.findById(p._id).lean()))!;
    expect(after.contractValue).toBe(1_134_000);
    expect(after.milestones).toHaveLength(2);

    const { invoiceId } = await run(() => billing.generateInvoice(after.milestones[0]._id));
    const inv = (await run(() => InvoiceModel.findById(invoiceId).lean()))!;
    expect([inv.amount, inv.sstAmount, inv.code]).toEqual([100_000, 8_000, expect.stringMatching(/^INV-\d{4}-0001$/)]);

    // Part payment, then the rest; never more than is owed, never dated ahead.
    const pay = (amount: number, receivedAt = new Date()) => run(() => billing.recordPayment(inv._id, { amount, receivedAt, method: "Bank transfer", reference: null }));
    const state = async () => {
      const i = (await run(() => InvoiceModel.findById(inv._id).lean()))!;
      const m = (await run(() => ProjectModel.findById(p._id).lean()))!.milestones[0];
      return [i.status, m.status, m.paidAmount];
    };
    await expect(pay(1_000, new Date(Date.now() + 2 * 86_400_000))).rejects.toThrow("can't be in the future");
    await pay(40_000);
    expect(await state()).toEqual(["PARTIALLY_PAID", "AWAITING_PAYMENT", 40_000]);
    await expect(pay(68_001)).rejects.toThrow("RM 680.00 still owed");
    await pay(68_000);
    expect(await state()).toEqual(["PAID", "PAID", 108_000]);
    await expect(pay(1)).rejects.toThrow("This invoice is already paid in full");

    // Reversing reopens the balance but keeps the row.
    const paid = (await run(() => InvoiceModel.findById(inv._id).lean()))!;
    await run(() => billing.reversePayment(inv._id, paid.payments[1]._id));
    await expect(run(() => billing.reversePayment(inv._id, paid.payments[1]._id))).rejects.toThrow("already reversed");
    expect(await state()).toEqual(["PARTIALLY_PAID", "AWAITING_PAYMENT", 40_000]);
    expect((await run(() => InvoiceModel.findById(inv._id).lean()))!.payments).toHaveLength(2);
  });

  it("invoices a milestone before it falls due, but not one on hold", async () => {
    const [p] = await run(() => ProjectModel.create([{ code: "PRJ-2026-0002", name: "Terrace", clientName: "B", siteAddress: "y", contractValue: 200_000, milestones: [
      { seq: 1, name: "Week 1", amount: 100_000, status: "NOT_YET_DUE" },
      { seq: 2, name: "Retention", amount: 100_000, status: "HELD" },
    ] }]));
    const { invoiceId } = await run(() => billing.generateInvoice(p.milestones[0]._id));
    expect((await run(() => ProjectModel.findById(p._id).lean()))!.milestones[0]).toMatchObject({ status: "AWAITING_PAYMENT", invoiceId: expect.anything() });
    expect(invoiceId).toBeTruthy();
    await expect(run(() => billing.generateInvoice(p.milestones[1]._id))).rejects.toThrow("on hold");
  });

  it("keeps the SST rate each quotation was priced at when the firm rate changes", async () => {
    const o = newId();
    const r = <T>(fn: () => Promise<T>) => asOrg(o, fn);
    await OrgModel.create([{ _id: o, companyName: "T", createdBy: newId(), sstBps: 800 }]);
    const [p] = await r(() => ProjectModel.create([{ code: "PRJ-2026-0003", name: "Rate", clientName: "C", siteAddress: "z" }]));
    const [q] = await r(() => QuotationModel.create([{
      code: "QT-2026-0009", revision: 1, projectId: p._id, status: "SENT", sstBps: 800,
      lineItems: [{ workPackage: "Tiling", bomCost: 70_000, markupPct: 40, clientPrice: 100_000 }],
      terms: [{ seq: 1, name: "Deposit", pct: 50 }, { seq: 2, name: "Handover", pct: 50 }],
    }]));
    await r(() => new QuotationsService().accept(q._id, { signedBy: null }));
    await OrgModel.updateOne({ _id: o }, { sstBps: 600 });

    const project = (await r(() => ProjectModel.findById(p._id).lean()))!;
    expect(project.contractValue).toBe(108_000);
    const { invoiceId } = await r(() => billing.generateInvoice(project.milestones[0]._id));
    const inv = (await r(() => InvoiceModel.findById(invoiceId).lean()))!;
    expect([inv.amount, inv.sstAmount, inv.sstBps]).toEqual([50_000, 4_000, 800]);
    const { cores: [core] } = await r(() => buildCores([project]));
    expect(core.quotations[0]).toMatchObject({ sstBps: 800, totals: { total: 108_000 } });
    expect((await r(() => new DashboardService().reports())).margins[0]).toMatchObject({ contract: 108_000, profit: 30_000 });
  });

  it("keeps a completed job's retention on Home, but out of the active KPIs", async () => {
    const o = newId();
    const r = <T>(fn: () => Promise<T>) => asOrg(o, async () => (setUser({ id: newId(), email: "o@t.my", name: "O", platformRole: null }), fn()));
    await OrgModel.create([{ _id: o, companyName: "T", createdBy: newId() }]);
    await r(() => ProjectModel.create([{ code: "PRJ-2026-0005", name: "Done", clientName: "E", siteAddress: "v", stage: "COMPLETED", contractValue: 100_000, milestones: [
      { seq: 1, name: "Retention", amount: 5_000, status: "NOT_YET_DUE", retention: true, dueDate: new Date(Date.now() - 86_400_000) },
    ] }]));
    const home = await r(() => new DashboardService().dashboard());
    expect(home.rows.map((x) => x.title)).toContain("Retention due");
    expect([home.kpis.activeProjects, home.kpis.contractValue, home.kpis.completedProjects]).toEqual([0, 0, 1]);
  });

  it("splits a milestone at the firm rate when no quotation is signed", async () => {
    const o = newId();
    const r = <T>(fn: () => Promise<T>) => asOrg(o, fn);
    await OrgModel.create([{ _id: o, companyName: "T", createdBy: newId(), sstBps: 600 }]);
    const [p] = await r(() => ProjectModel.create([{ code: "PRJ-2026-0004", name: "Legacy", clientName: "D", siteAddress: "w", milestones: [{ seq: 1, name: "Deposit", amount: 106_000, status: "AWAITING_PAYMENT" }] }]));
    const { invoiceId } = await r(() => billing.generateInvoice(p.milestones[0]._id));
    const inv = (await r(() => InvoiceModel.findById(invoiceId).lean()))!;
    expect([inv.amount, inv.sstAmount, inv.sstBps]).toEqual([100_000, 6_000, 600]);
  });

  it("edits a VO only as a draft; a rejected or withdrawn VO adds nothing to the contract", async () => {
    const o = newId();
    const r = <T>(fn: () => Promise<T>) => asOrg(o, fn);
    await OrgModel.create([{ _id: o, companyName: "T", createdBy: newId() }]);
    const [p] = await r(() => ProjectModel.create([{ code: "PRJ-2026-0005", name: "VOs", clientName: "E", siteAddress: "v", contractValue: 100_000 }]));
    await r(() => QuotationModel.create([{ code: "QT-2026-0005", revision: 1, sstBps: 600, projectId: p._id, status: "ACCEPTED" }]));
    const vo = { title: "Shelf", description: "One more", reason: null, raisedBy: null, cost: 10_000, price: 12_000, bomItemId: null, programmeImpact: null, file: null };
    const create = async () => new Types.ObjectId((await r(() => vos.create(p._id, vo))).id);
    const read = (id: Types.ObjectId) => r(() => VariationOrderModel.findById(id).lean());

    const a = await create();
    await r(() => vos.update(a, { ...vo, cost: 20_000, price: 24_000 }));
    expect((await read(a))!.amount).toBe(25_440); // 24,000 + 6% SST at the contract's rate
    await r(() => vos.send(a));
    await expect(r(() => vos.update(a, vo))).rejects.toThrow("Only a draft");
    await r(() => vos.reject(a, { reason: "Too dear" }));
    expect(await read(a)).toMatchObject({ status: "REJECTED", closedReason: "Too dear" });
    await expect(r(() => vos.accept(a, { signedBy: null }))).rejects.toThrow("Send the variation order");

    const b = await create();
    await r(() => vos.withdraw(b, { reason: null }));
    await expect(r(() => vos.withdraw(b, { reason: null }))).rejects.toThrow("can't be withdrawn");
    const after = (await r(() => ProjectModel.findById(p._id).lean()))!;
    expect([after.contractValue, after.milestones.length]).toEqual([100_000, 0]);

    // Only a withdrawn VO can be deleted; the audit log keeps it.
    await expect(r(() => vos.remove(a))).rejects.toThrow("Only a withdrawn variation order");
    await r(() => vos.remove(b));
    expect(await read(b)).toBeNull();
    expect(await r(() => AuditModel.exists({ action: "vo.deleted", entityId: b }))).toBeTruthy();
    expect((await read(await r(async () => new Types.ObjectId((await vos.create(p._id, { ...vo, cost: 0, price: 50_000 })).id))))!.cost).toBe(0); // no cost, on purpose
  });

  it("voids a wrong invoice with a credit note for the same amount and SST, and frees its milestone", async () => {
    const o = newId();
    const r = <T>(fn: () => Promise<T>) => asOrg(o, fn);
    await OrgModel.create([{ _id: o, companyName: "T", createdBy: newId() }]);
    const [p] = await r(() => ProjectModel.create([{ code: "PRJ-2026-0006", name: "Void", clientName: "F", siteAddress: "w", contractValue: 108_000, milestones: [{ seq: 1, name: "Deposit", amount: 108_000, status: "AWAITING_PAYMENT" }] }]));
    await r(() => QuotationModel.create([{ code: "QT-2026-0006", revision: 1, sstBps: 800, projectId: p._id, status: "ACCEPTED" }]));
    const milestoneId = p.milestones[0]._id;
    const first = new Types.ObjectId((await r(() => billing.generateInvoice(milestoneId))).invoiceId);

    await r(() => billing.recordPayment(first, { amount: 1_000, receivedAt: new Date(), method: "Cash", reference: null }));
    await expect(r(() => billing.voidInvoice(first, { reason: "Wrong client" }))).rejects.toThrow("Reverse the payments");
    const paidRow = (await r(() => InvoiceModel.findById(first).lean()))!.payments[0]._id;
    await r(() => billing.reversePayment(first, paidRow));

    const { creditNoteCode, cancelled } = await r(() => billing.voidInvoice(first, { reason: "Wrong client" }));
    expect([creditNoteCode, cancelled]).toEqual([expect.stringMatching(/^CN-\d{4}-0001$/), false]);
    const cn = (await r(() => CreditNoteModel.findOne({ invoiceId: first }).lean()))!;
    expect([cn.amount, cn.sstAmount, cn.sstBps, cn.reason]).toEqual([100_000, 8_000, 800, "Wrong client"]);
    expect(await r(() => InvoiceModel.findById(first).lean())).toMatchObject({ status: "VOID", voidReason: "Wrong client", creditNoteId: cn._id });
    expect((await r(() => ProjectModel.findById(p._id).lean()))!.milestones[0]).toMatchObject({ status: "AWAITING_PAYMENT", invoiceId: null });
    await expect(r(() => billing.voidInvoice(first, { reason: "Again" }))).rejects.toThrow("already void");
    await expect(r(() => billing.recordPayment(first, { amount: 1_000, receivedAt: new Date(), method: "Cash", reference: null }))).rejects.toThrow("is void");

    // The milestone can be invoiced again; both invoices and the credit note stay on record.
    const second = (await r(() => billing.generateInvoice(milestoneId))).invoiceId;
    expect(second).not.toBe(String(first));
    expect(await r(() => InvoiceModel.countDocuments({ milestoneId }))).toBe(2);
    const [core] = (await r(async () => buildCores([(await ProjectModel.findById(p._id).lean())!]))).cores;
    expect(core.milestones[0].invoice?.id).toBe(second);
    expect(core.milestones[0].voidedInvoices?.map((i) => [i.status, i.creditNote?.code])).toEqual([["VOID", creditNoteCode]]);
    expect(await r(() => AuditModel.countDocuments({ action: { $in: ["invoice.voided", "credit_note.issued"] } }))).toBe(2);
  });
});

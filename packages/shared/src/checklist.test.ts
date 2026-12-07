import { describe, expect, it } from "vitest";
import { stageChecklist } from "./checklist";
import type { ProjectCore } from "./dto";

const invoice = (amount: number, paid: number, status = "ISSUED") => ({ amount, sstAmount: 0, paidAmount: paid, status });
const project = {
  quotations: [],
  milestones: [
    { amount: 50_000, invoice: invoice(50_000, 20_000) },
    { amount: 26_300, invoice: null },
    { amount: 10_000, invoice: invoice(10_000, 10_000, "PAID") },
  ],
  variationOrders: [{ status: "CLIENT_REVIEW" }, { status: "REJECTED" }],
  purchaseOrders: [{ id: "po1", rfqId: "r1", status: "ISSUED", milestones: [{ amount: 8_000, paidAmount: 3_000, status: "INVOICED" }] }],
  rfqs: [{ id: "r1" }, { id: "r2" }],
} as unknown as ProjectCore;

describe("stageChecklist", () => {
  it("lists open money and paperwork before completing, and names the unpaid RM", () => {
    const c = stageChecklist(project, "COMPLETED");
    expect(c.items.map((i) => i.key)).toEqual(["unpaid-invoices", "not-invoiced", "open-vos", "vendor-owed", "open-rfqs", "no-quotation"]);
    expect(c.outstanding).toBe(30_000 + 26_300);
    expect(c.confirm).toBe("Complete with RM 563 unpaid");
  });

  it("on cancel, leaves out what won't be billed and lists what was issued", () => {
    const c = stageChecklist(project, "CANCELLED");
    expect(c.items.map((i) => i.key)).toEqual(["unpaid-invoices", "open-vos", "vendor-owed", "open-rfqs", "issued"]);
    expect(c.items.at(-1)!.text).toBe("1 purchase order and 2 client invoices issued. Cancel or credit them separately.");
  });

  it("has nothing to say about a finished job", () => {
    const c = stageChecklist({ ...project, quotations: [{ status: "ACCEPTED" }], milestones: [], variationOrders: [], purchaseOrders: [], rfqs: [] } as unknown as ProjectCore, "COMPLETED");
    expect(c).toEqual({ items: [], outstanding: 0, confirm: "Complete job" });
  });
});

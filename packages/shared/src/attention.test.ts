import { describe, expect, it } from "vitest";
import { attentionOrder, getAttention } from "./attention";
import type { ProjectCore } from "./dto";

const NOW = new Date("2026-03-10T03:00:00Z");
const base = { workItems: [], bomItems: [], rfqs: [], purchaseOrders: [], quotations: [], variationOrders: [], milestones: [], files: [] } as unknown as ProjectCore;
const invoice = (dueDate: string, status = "ISSUED") => ({ id: "i", code: "INV-2026-0001", dueDate: new Date(dueDate), status, paidAmount: 0 });
const project = (milestones: unknown[]) => ({ ...base, quotations: [{ status: "ACCEPTED" }], milestones }) as unknown as ProjectCore;

describe("getAttention", () => {
  it("calls an unpriced job 'Not priced yet', low priority, not blocked", () => {
    const [row] = getAttention(base, { ready: false, blockers: [{ message: "Add at least one BOM line", tab: "bom" }], priced: 0 } as never, NOW);
    expect(row).toMatchObject({ title: "Not priced yet", priority: "low", money: false });
  });

  it("keeps 'blocked' once some of the work is priced", () => {
    const [row] = getAttention(base, { ready: false, blockers: [{ message: "Price the tiling", tab: "bom" }], priced: 2 } as never, NOW);
    expect(row).toMatchObject({ title: "Quotation is blocked", priority: "medium" });
  });

  it("flags a client invoice the day after it falls due", () => {
    const due = (d: string) => getAttention(project([{ name: "Deposit", status: "AWAITING_PAYMENT", amount: 100_000, paidAmount: 0, invoice: invoice(d) }]), { ready: true, blockers: [], priced: 1 } as never, NOW)[0];
    expect(due("2026-03-09")).toMatchObject({ title: "Invoice overdue", status: "Overdue", priority: "high", money: true });
    expect(due("2026-03-10")).toMatchObject({ title: "Payment outstanding", money: true });
  });

  it("ranks money rows above setup rows", () => {
    const rows = [
      { priority: "high", money: false },
      { priority: "medium", money: true },
      { priority: "low", money: false },
      { priority: "high", money: true },
    ].sort(attentionOrder);
    expect(rows).toEqual([{ priority: "high", money: true }, { priority: "medium", money: true }, { priority: "high", money: false }, { priority: "low", money: false }]);
  });

  it("reminds on Home when the retention falls due", () => {
    const retention = (dueDate: string) => getAttention(project([{ name: "Retention release", status: "NOT_YET_DUE", amount: 5_000, retention: true, dueDate: new Date(dueDate), invoice: null }]), { ready: true, blockers: [], priced: 1 } as never, NOW);
    expect(retention("2026-03-10")[0]).toMatchObject({ title: "Retention due", priority: "high", money: true });
    expect(retention("2026-03-11")).toEqual([]);
  });
});

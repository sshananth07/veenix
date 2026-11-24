import { describe, expect, it } from "vitest";
import { jobProfit } from "./profit";

const signed = {
  status: "ACCEPTED", sstBps: 800, discount: 10_000,
  lineItems: [
    { bomItemId: "b1", bomCost: 60_000, clientPrice: 100_000 }, // outsourced, awarded at 55,000
    { bomItemId: "b2", bomCost: 20_000, clientPrice: 30_000 },
    { bomItemId: null, bomCost: 5_000, clientPrice: 10_000 },
  ],
};
const project = {
  contractValue: 140_400 + 54_000, // (140,000 - 10,000) × 1.08, plus VO
  quotations: [signed],
  bomItems: [{ id: "b1", awarded: { poId: "p", amount: 55_000 } }, { id: "b2", awarded: null }],
  variationOrders: [
    { status: "ACCEPTED", amount: 54_000, price: 50_000, cost: 40_000 },
    { status: "REJECTED", amount: 99_000, price: 90_000, cost: 1 },
    { status: "ACCEPTED", amount: 10_800, price: null, cost: null }, // from before cost was captured
  ],
};

describe("jobProfit", () => {
  it("counts the signed quote net of discount, accepted VOs and awarded PO costs", () => {
    const p = jobProfit({ ...project, contractValue: project.contractValue + 10_800 } as never)!;
    expect(p).toMatchObject({ contract: 205_200, revenue: 130_000 + 50_000 + 10_000, cost: 55_000 + 20_000 + 5_000 + 40_000 });
    expect(p.profit).toBe(190_000 - 120_000);
    expect(p.marginPct).toBeCloseTo((70_000 / 190_000) * 100);
  });
  it("is null until a quotation is signed", () => {
    expect(jobProfit({ ...project, quotations: [{ ...signed, status: "SENT" }] } as never)).toBeNull();
  });
});

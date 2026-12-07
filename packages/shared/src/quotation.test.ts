import { describe, expect, it } from "vitest";
import { quotationExpired, quotationTotals } from "./quotation";

describe("quotationTotals", () => {
  it("totals cost, price, SST and margin in sen", () => {
    const t = quotationTotals([{ bomCost: 100000, clientPrice: 140000 }, { bomCost: 50000, clientPrice: 70000 }], 800);
    expect(t).toEqual({ cost: 150000, subtotal: 210000, discount: 0, sst: 16800, total: 226800, profit: 60000, marginPct: (60000 / 210000) * 100 });
  });
  it("takes the discount off before SST, and off the profit", () => {
    const t = quotationTotals([{ bomCost: 700000, clientPrice: 1000000 }], 800, 200000);
    expect(t).toMatchObject({ subtotal: 1000000, discount: 200000, sst: 64000, total: 864000, profit: 100000, marginPct: 12.5 });
  });
});

describe("quotationExpired", () => {
  const now = new Date("2026-03-10T03:00:00Z"); // 11:00 MYT on 10 Mar
  it("is past its date only from the day after", () => {
    expect(quotationExpired({ validUntil: new Date("2026-03-10") }, now)).toBe(false);
    expect(quotationExpired({ validUntil: new Date("2026-03-09") }, now)).toBe(true);
    expect(quotationExpired({ validUntil: null }, now)).toBe(false);
  });
});

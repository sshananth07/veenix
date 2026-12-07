import { describe, expect, it } from "vitest";
import { nextToInvoice } from "./payment-terms";

const now = new Date("2026-03-10T03:00:00Z");
const m = (seq: number, extra: object = {}) => ({ seq, name: `M${seq}`, status: "NOT_YET_DUE", invoice: null, ...extra });

describe("nextToInvoice", () => {
  it("is the first milestone in schedule order without an invoice", () => {
    expect(nextToInvoice([m(3), m(1, { invoice: {} }), m(2)], now)?.name).toBe("M2");
  });
  it("skips held milestones and a retention that isn't due", () => {
    expect(nextToInvoice([m(1, { status: "HELD" }), m(2, { retention: true, dueDate: new Date("2026-09-01") })], now)).toBeNull();
    expect(nextToInvoice([m(1, { retention: true, dueDate: new Date("2026-03-01") })], now)?.name).toBe("M1");
  });
  it("is nothing once every milestone is invoiced", () => {
    expect(nextToInvoice([m(1, { invoice: {} })], now)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { addMonths, mytMonth, mytStartOfDay, mytStartOfMonth, mytYear, toDateInput } from "./time";

describe("Malaysia time", () => {
  it("rolls the year at Malaysian midnight, not UTC midnight", () => {
    expect(mytYear(new Date("2026-12-31T16:30:00Z"))).toBe(2027);
    expect(mytYear(new Date("2026-12-31T15:30:00Z"))).toBe(2026);
  });
  it("finds the start of the Malaysian day", () => {
    expect(mytStartOfDay(new Date("2026-05-10T20:00:00Z")).toISOString()).toBe("2026-05-10T16:00:00.000Z");
  });
  it("gives the Malaysian date for date inputs", () => {
    expect(toDateInput(new Date("2026-05-10T20:00:00Z"))).toBe("2026-05-11");
  });
});

describe("addMonths", () => {
  it("keeps the calendar day, or the month's last day", () => {
    expect(addMonths(new Date("2026-03-01"), 6)).toEqual(new Date("2026-09-01"));
    expect(addMonths(new Date("2026-08-31"), 6)).toEqual(new Date("2027-02-28"));
  });
});

describe("Malaysian months", () => {
  it("a UTC evening on the last day is already next month in Malaysia", () => {
    expect(mytMonth(new Date("2026-11-30T16:30:00Z"))).toBe("2026-12");
    expect(mytMonth(new Date("2026-11-30T15:59:59Z"))).toBe("2026-11");
    expect(mytStartOfMonth(new Date("2026-12-15T04:00:00Z")).toISOString()).toBe("2026-11-30T16:00:00.000Z");
    expect(mytStartOfMonth(new Date("2026-01-01T03:00:00Z")).toISOString()).toBe("2025-12-31T16:00:00.000Z");
  });
});

import { describe, expect, it } from "vitest";
import { MY_STATES, stateFromPostcode } from "./address";

describe("stateFromPostcode", () => {
  it("suggests the usual state, and nothing for a partial or unknown postcode", () => {
    expect(["47301", "50450", "62000", "81300", "88000", "93350", "10200", "01000"].map(stateFromPostcode)).toEqual([
      "Selangor", "W.P. Kuala Lumpur", "W.P. Putrajaya", "Johor", "Sabah", "Sarawak", "Pulau Pinang", "Perlis",
    ]);
    expect([stateFromPostcode("4730"), stateFromPostcode("99999"), stateFromPostcode("abcde")]).toEqual([null, null, null]);
  });
  it("only names states the address form offers", () => {
    for (let p = 0; p < 100; p++) {
      const s = stateFromPostcode(`${String(p).padStart(2, "0")}000`);
      if (s) expect(MY_STATES).toContain(s);
    }
  });
});

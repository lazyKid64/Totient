import { describe, expect, it } from "vitest";
import { feeFor } from "./relayer";

describe("feeFor", () => {
  it("covers gas wanted at the price, rounded up", () => {
    expect(feeFor(40_000_000, 1)).toBe("40000ugnot");
    expect(feeFor(1_001, 1)).toBe("2ugnot");
    expect(feeFor(20_000_000, 2.5)).toBe("50000ugnot");
  });
  it("refuses a bad price", () => {
    expect(() => feeFor(1, 0)).toThrow();
    expect(() => feeFor(1, Number.NaN)).toThrow();
  });
});

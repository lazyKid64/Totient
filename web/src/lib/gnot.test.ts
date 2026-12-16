import { describe, expect, it } from "vitest";
import { fmtGnot, parseGnotToUgnot } from "./gnot";

describe("GNOT amounts", () => {
  it("formats every ugnot exactly", () => {
    expect(fmtGnot(0)).toBe("0 GNOT");
    expect(fmtGnot(5_000_000)).toBe("5 GNOT");
    expect(fmtGnot(250_000)).toBe("0.25 GNOT");
    // Four decimals used to turn these into "0 GNOT" and "2 GNOT".
    expect(fmtGnot(10)).toBe("0.00001 GNOT");
    expect(fmtGnot(1_999_999)).toBe("1.999999 GNOT");
  });

  it("parses what it prints and refuses the rest", () => {
    for (const n of [0, 1, 1_000, 123_456, 1_999_999, 5_000_000]) expect(parseGnotToUgnot(fmtGnot(n).replace(" GNOT", ""))).toBe(n);
    for (const bad of ["", "-1", "1e3", "0.0000001", "1,5", ".5", "abc"]) expect(parseGnotToUgnot(bad), bad).toBeNull();
  });
});

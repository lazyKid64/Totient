import { describe, expect, it } from "vitest";
import { goString, parseEval } from "./evalparse";

describe("parseEval", () => {
  it("parses SessionOf output from a real node", () => {
    // Captured from tools/run_flow_integration.py on gno v1.8.1-rc.1.
    const out = '("a71bda3cbfff6f7ad9a2bebb548b429ffda7d613d09eb30a212fbd3d2f9c03cd" string)\n(1796817998 int64)\n(1 int64)\n(true bool)\n';
    expect(parseEval(out)).toEqual([
      { type: "string", value: "a71bda3cbfff6f7ad9a2bebb548b429ffda7d613d09eb30a212fbd3d2f9c03cd" },
      { type: "int64", value: 1796817998 },
      { type: "int64", value: 1 },
      { type: "bool", value: true },
    ]);
  });
  it("parses escaped strings", () => {
    expect(parseEval('("keys: key is in its \\"delay\\"" string)')[0].value).toBe('keys: key is in its "delay"');
  });
  it("rejects anything else", () => {
    expect(() => parseEval("(slice[(1 int)] []int)")).toThrow();
    expect(() => parseEval("garbage")).toThrow();
    expect(() => parseEval("(99999999999999999999 int64)")).toThrow();
  });
  it("only quotes safe arguments", () => {
    expect(goString("abc-_.:9")).toBe('"abc-_.:9"');
    expect(() => goString('a"); panic("x')).toThrow();
  });
});

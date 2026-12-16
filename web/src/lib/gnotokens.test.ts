import { describe, expect, it } from "vitest";
import { PRESETS, realmFile } from "@/app/build/presets";
import { tokenize } from "./gnotokens";

describe("tokenize", () => {
  it("never changes the code it colours", () => {
    for (const p of PRESETS) {
      for (const line of realmFile(p, "gno.land/r/x/v2", "myapp:", "gno.land/r/you/myapp").split("\n")) {
        expect(
          tokenize(line)
            .map((t) => t.text)
            .join(""),
        ).toBe(line);
      }
    }
  });

  it("tells strings, comments and Totient calls apart", () => {
    const kinds = tokenize('id := totient.Authorize(cross(cur), "a // b") // func').map((t) => [t.kind, t.text]);
    expect(kinds).toContainEqual(["totient", "totient.Authorize"]);
    expect(kinds).toContainEqual(["func", "cross"]);
    expect(kinds).toContainEqual(["string", '"a // b"']);
    expect(kinds).toContainEqual(["comment", "// func"]);
  });
});

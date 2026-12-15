import { describe, expect, it } from "vitest";
import { chainOnlyRow, summarize, type WatchRow } from "./keywatch";

const google = (verdict: WatchRow["verdict"]): WatchRow => ({ kid: "g", google: true, chain: "active", verdict });

describe("key watcher", () => {
  it("raises an alarm for a key Google never published that waits out its delay", () => {
    const r = chainOnlyRow({ kid: "fake", status: "keys: key is in its public delay (rule 19)", activeFrom: 1 });
    expect(r.verdict).toBe("unknown");
    expect(summarize([google("match"), r])).toBe("mismatch");
  });
  it("raises an alarm for a half-approved key Google does not publish", () => {
    expect(chainOnlyRow({ kid: "fake", status: "keys: key lacks threshold approvals (rule 19)" }).verdict).toBe("unknown");
  });
  it("never calls an active key that Google does not publish harmless", () => {
    const r = chainOnlyRow({ kid: "old", status: "active" });
    expect(r.verdict).toBe("unlisted");
    expect(summarize([google("match"), r])).toBe("unlisted");
  });
  it("ignores revoked and expired keys", () => {
    expect(chainOnlyRow({ kid: "x", status: "keys: key was revoked (rule 19)" }).verdict).toBe("inactive");
    expect(chainOnlyRow({ kid: "x", status: "keys: key expired (rule 19)" }).verdict).toBe("inactive");
  });
  it("is in sync only when every Google key matches and nothing else is usable", () => {
    expect(summarize([google("match"), google("match")])).toBe("in-sync");
    expect(summarize([google("match"), google("pending")])).toBe("gap");
    expect(summarize([google("mismatch")])).toBe("mismatch");
  });
});

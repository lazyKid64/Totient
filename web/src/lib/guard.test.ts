import { describe, expect, it } from "vitest";
import { admitRequest, admitSpend, DURABLE, hit, once, reserveGas } from "./guard";
import { cleanMessage } from "./guestbook";

const req = (body: string, headers: Record<string, string> = {}) =>
  new Request("http://localhost:3000/api/vote", { method: "POST", body, headers: { host: "localhost:3000", ...headers } });

describe("guard (in-memory mode)", () => {
  it("runs without Redis in tests", () => expect(DURABLE).toBe(false));

  it("limits hits per window", async () => {
    const k = `t-${Math.random()}`;
    for (let i = 0; i < 3; i++) expect(await hit(k, 3, 60)).toBe(true);
    expect(await hit(k, 3, 60)).toBe(false);
  });

  it("refuses a duplicate in-flight request", async () => {
    const k = `o-${Math.random()}`;
    expect(await once(k, 60)).toBe(true);
    expect(await once(k, 60)).toBe(false);
  });

  it("keeps the daily gas budget", async () => {
    expect(await reserveGas(1_000_000_000)).toBe(true);
    expect(await reserveGas(10_000_000_000)).toBe(false); // over the 3B default, nothing reserved
    expect(await reserveGas(1_000_000_000)).toBe(true);
  });

  it("refuses cross-site, oversized and non-object bodies", async () => {
    expect("res" in (await admitRequest(req("{}", { origin: "https://evil.example" }), "t1", 100))).toBe(true);
    const big = await admitRequest(req(JSON.stringify({ x: "a".repeat(9000) })), "t2", 100);
    expect("res" in big && big.res.status).toBe(413);
    const arr = await admitRequest(req("[1]"), "t3", 100);
    expect("res" in arr && arr.res.status).toBe(400);
    const ok = await admitRequest(req('{"a":1}', { origin: "http://localhost:3000" }), "t4", 100);
    expect("body" in ok && ok.body.a).toBe(1);
  });

  it("checks the IP limit before parsing the body", async () => {
    const r = () => req("not json", { "x-real-ip": "10.9.9.9" });
    expect(((await admitRequest(r(), "t5", 1)) as { res: Response }).res.status).toBe(400);
    expect(((await admitRequest(r(), "t5", 1)) as { res: Response }).res.status).toBe(429);
  });

  it("stops paying below the relayer floor", async () => {
    const res = await admitSpend({
      route: "t6",
      subject: "s",
      perSubject: 5,
      subjectWindowSec: 60,
      globalPerHour: 5,
      gas: 1,
      balance: async () => 1,
    });
    expect(res?.status).toBe(503);
  });
});

describe("cleanMessage", () => {
  it("refuses characters that disguise a message or trim differently", () => {
    for (const bad of ["hi\u0085", "﻿hi", "a‮b", "a​b", "a\u0007"]) expect(cleanMessage(bad)).toBeNull();
    expect(cleanMessage("  hello, Gno  ")).toBe("hello, Gno");
  });
});

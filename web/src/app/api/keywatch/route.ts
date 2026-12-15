import { NextResponse } from "next/server";
import { getProvider, readKeys } from "@/lib/chain";
import { GOOGLE_JWKS_URL, REALMS } from "@/lib/config";
import { goString } from "@/lib/evalparse";
import { allow, clientIp } from "@/lib/ratelimit";

// Compares the keys Google publishes with the keys the on-chain registry
// serves. A watcher for the one trusted step: if attesters ever posted a key
// Google never published, this shows "mismatch" in public.

export type WatchRow = {
  kid: string;
  google: boolean;
  chain: string; // registry status, or "missing"
  verdict: "match" | "pending" | "missing" | "mismatch" | "retired" | "inactive";
  activeFrom?: number;
};

let cache: { at: number; body: unknown } | null = null;

const strip = (h: string) => h.toLowerCase().replace(/^(00)+/, "");

async function load() {
  const [jwks, reg, p] = await Promise.all([
    fetch(GOOGLE_JWKS_URL, { cache: "no-store" }).then((r) =>
      r.ok ? (r.json() as Promise<{ keys: { kid: string; n: string }[] }>) : Promise.reject(),
    ),
    readKeys(),
    getProvider(),
  ]);
  const google = new Map(jwks.keys.map((k) => [k.kid, Buffer.from(k.n, "base64url").toString("hex")]));
  const onChain = new Map(reg.keys.map((k) => [k.kid, k]));
  const rows: WatchRow[] = [];
  for (const [kid, n] of google) {
    const k = onChain.get(kid);
    if (!k) {
      rows.push({ kid, google: true, chain: "missing", verdict: "missing" });
      continue;
    }
    if (k.status !== "active") {
      const pending = k.status.includes("delay");
      rows.push({ kid, google: true, chain: k.status, verdict: pending ? "pending" : "inactive", activeFrom: k.activeFrom });
      continue;
    }
    const out = await p.evaluateExpression(REALMS.keys, `Lookup(${goString(kid)})`);
    const m = /\(slice\[0x([0-9A-Fa-f]+)\] \[\]uint8\)/.exec(out);
    rows.push({ kid, google: true, chain: "active", verdict: m && strip(m[1]) === strip(n) ? "match" : "mismatch" });
  }
  for (const k of reg.keys) {
    if (!google.has(k.kid))
      rows.push({ kid: k.kid, google: false, chain: k.status, verdict: k.status === "active" ? "retired" : "inactive" });
  }
  const alarm = rows.some((r) => r.verdict === "mismatch");
  const gap = rows.some((r) => r.google && r.verdict !== "match");
  return {
    ok: true,
    checkedAt: Math.floor(Date.now() / 1000),
    source: GOOGLE_JWKS_URL,
    registry: REALMS.keys,
    summary: alarm ? "mismatch" : gap ? "gap" : "in-sync",
    rows,
  };
}

export async function GET(req: Request) {
  if (!allow(`keywatch:${clientIp(req.headers)}`, 30, 60_000)) return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  try {
    if (!cache || Date.now() - cache.at > 60_000) cache = { at: Date.now(), body: await load() };
    return NextResponse.json(cache.body);
  } catch {
    return NextResponse.json({ ok: false, error: "could not compare Google's keys with the registry" }, { status: 502 });
  }
}

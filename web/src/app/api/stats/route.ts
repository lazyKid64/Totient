import { NextResponse } from "next/server";
import { getProvider, readGuestbook, readKeys, readPolls } from "@/lib/chain";
import { CHAIN_ID } from "@/lib/config";
import { allow, clientIp } from "@/lib/ratelimit";

// Live figures for the landing page, read from the chain. One read serves
// every visitor for 15 seconds, so the page never loads the RPC node.
export type Stats = {
  chain: string;
  block: number;
  votes: number;
  polls: number;
  guestbook: number;
  attesters: number;
  threshold: number;
  activeKeys: number;
  /** Seconds a newly approved Google key waits before it is usable. */
  keyDelay: number;
};

let cache: { at: number; stats: Stats } | null = null;
let inflight: Promise<Stats> | null = null;

async function load(): Promise<Stats> {
  const p = await getProvider();
  const [block, polls, keys, book] = await Promise.all([p.getBlockNumber(), readPolls(), readKeys(), readGuestbook()]);
  return {
    chain: CHAIN_ID,
    block,
    votes: polls.reduce((n, q) => n + q.counts.reduce((a, b) => a + b, 0), 0),
    polls: polls.length,
    guestbook: book.count,
    attesters: keys.attesters.length,
    threshold: keys.threshold,
    activeKeys: keys.keys.filter((k) => k.status === "active").length,
    keyDelay: keys.delay,
  };
}

export async function GET(req: Request) {
  if (!allow(`stats:${clientIp(req.headers)}`, 60, 60_000)) {
    return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  }
  const now = Date.now();
  if (!cache || now - cache.at > 15_000) {
    inflight ??= load().finally(() => (inflight = null));
    try {
      cache = { at: now, stats: await inflight };
    } catch {
      if (!cache) return NextResponse.json({ ok: false, error: "could not read the chain" }, { status: 502 });
    }
  }
  return NextResponse.json(
    { ok: true, stats: cache.stats },
    { headers: { "cache-control": "public, s-maxage=15, stale-while-revalidate=60" } },
  );
}

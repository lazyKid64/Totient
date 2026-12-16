import { NextResponse } from "next/server";
import { getProvider } from "@/lib/chain";
import { CHAIN_ID } from "@/lib/config";
import { allow, clientIp } from "@/lib/ratelimit";

// Relays a transaction exactly as the node stored it. The browser hashes the
// bytes itself, so this route cannot substitute a different transaction.
export async function GET(req: Request) {
  if (!allow(`tx:${clientIp(req.headers)}`, 30, 60_000)) return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  const hash = new URL(req.url).searchParams.get("hash") ?? "";
  if (!/^[0-9a-f]{64}$/.test(hash))
    return NextResponse.json({ ok: false, error: "hash must be 64 lowercase hex characters" }, { status: 400 });
  try {
    const p = await getProvider();
    const r = await p.getTransaction(hash);
    const base = r.tx_result.ResponseBase;
    // The block time is the "now" the realm checked the token against.
    const block = await p.getBlock(Number(r.height)).catch(() => null);
    const t = block ? Date.parse(block.block_meta.header.time) : NaN;
    return NextResponse.json({
      ok: true,
      chain: CHAIN_ID,
      height: Number(r.height),
      tx: r.tx,
      failed: base.Error != null,
      data: base.Data ? Buffer.from(base.Data, "base64").toString("utf8") : "",
      gasUsed: Number(r.tx_result.GasUsed),
      blockTime: Number.isFinite(t) ? Math.floor(t / 1000) : null,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "the node has no transaction with this hash" }, { status: 404 });
  }
}

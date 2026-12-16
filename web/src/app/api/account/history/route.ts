import { NextResponse } from "next/server";
import { ACCOUNT_ENABLED } from "@/lib/config";
import { readHistory } from "@/lib/indexer";
import { allow, clientIp } from "@/lib/ratelimit";

// What an identity's Totient Account did, from the realm's public events.
export async function GET(req: Request) {
  if (!ACCOUNT_ENABLED) return NextResponse.json({ ok: false, error: "Totient Account is not enabled here" }, { status: 503 });
  if (!allow(`history:${clientIp(req.headers)}`, 30, 60_000))
    return NextResponse.json({ ok: false, error: "Too many requests. Wait a minute and try again." }, { status: 429 });
  const params = new URL(req.url).searchParams;
  const id = params.get("id") ?? "";
  const before = params.get("before") ?? "";
  if (!/^[0-9a-f]{64}$/.test(id) || !/^([1-9]\d{0,14})?$/.test(before))
    return NextResponse.json({ ok: false, error: "bad request" }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, ...(await readHistory(id, before ? Number(before) : undefined)) });
  } catch {
    return NextResponse.json({ ok: false, error: "The history service is not answering." }, { status: 502 });
  }
}

import { NextResponse } from "next/server";
import { readSession } from "@/lib/chain";
import { allow, clientIp } from "@/lib/ratelimit";
import { PUB_RE } from "@/lib/verify";

export async function GET(req: Request) {
  if (!allow(`session:${clientIp(req.headers)}`, 60, 60_000)) {
    return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  }
  const pub = new URL(req.url).searchParams.get("pub") ?? "";
  if (!PUB_RE.test(pub)) return NextResponse.json({ ok: false, error: "bad session key" }, { status: 400 });
  try {
    const s = await readSession(pub);
    return NextResponse.json({ ok: true, session: s });
  } catch {
    return NextResponse.json({ ok: false, error: "could not read the chain" }, { status: 502 });
  }
}

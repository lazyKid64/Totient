import { NextResponse } from "next/server";
import { readKeys } from "@/lib/chain";
import { allow, clientIp } from "@/lib/ratelimit";

export async function GET(req: Request) {
  if (!allow(`keys:${clientIp(req.headers)}`, 60, 60_000)) return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  try {
    return NextResponse.json({ ok: true, registry: await readKeys() });
  } catch {
    return NextResponse.json({ ok: false, error: "could not read the key registry" }, { status: 502 });
  }
}

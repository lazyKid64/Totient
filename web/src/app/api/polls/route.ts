import { NextResponse } from "next/server";
import { readPolls } from "@/lib/chain";
import { allow, clientIp } from "@/lib/ratelimit";

export async function GET(req: Request) {
  if (!allow(`polls:${clientIp(req.headers)}`, 120, 60_000)) {
    return NextResponse.json({ ok: false, error: "slow down" }, { status: 429 });
  }
  try {
    return NextResponse.json({ ok: true, polls: await readPolls() });
  } catch {
    return NextResponse.json({ ok: false, error: "could not read the chain" }, { status: 502 });
  }
}

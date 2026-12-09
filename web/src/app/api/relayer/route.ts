import { NextResponse } from "next/server";
import { relayerInfo } from "@/lib/relayer";

export async function GET() {
  try {
    return NextResponse.json({ ok: true, ...(await relayerInfo()) });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    return NextResponse.json(
      { ok: false, error: msg.includes("RELAYER_MNEMONIC") ? "relayer not configured" : "could not read the chain" },
      { status: 503 },
    );
  }
}

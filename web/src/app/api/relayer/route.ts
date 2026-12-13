import { NextResponse } from "next/server";
import { relayerInfo } from "@/lib/relayer";
import { DAILY_GAS, DURABLE, FLOOR, gasToday } from "@/lib/guard";

export async function GET() {
  try {
    const info = await relayerInfo();
    const spent = await gasToday().catch(() => -1);
    return NextResponse.json({
      ok: true,
      ...info,
      low: info.balance < FLOOR * 4,
      paused: info.balance < FLOOR,
      limits: { durable: DURABLE, dailyGas: DAILY_GAS, gasToday: spent },
    });
  } catch (e) {
    const msg = (e as Error).message ?? "";
    return NextResponse.json(
      {
        ok: false,
        error: msg.includes("relayer key is invalid")
          ? "relayer key is invalid"
          : msg.includes("RELAYER_MNEMONIC")
            ? "relayer not configured"
            : "could not read the chain",
      },
      { status: 503 },
    );
  }
}

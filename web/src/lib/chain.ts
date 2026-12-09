import "server-only";
import { GnoJSONRPCProvider } from "@gnolang/gno-js-client";
import { REALMS, RPC_URL } from "./config";
import { goString, parseEval } from "./evalparse";

let provider: Promise<GnoJSONRPCProvider> | null = null;

export function getProvider(): Promise<GnoJSONRPCProvider> {
  if (!provider) {
    provider = GnoJSONRPCProvider.create(RPC_URL).catch((e) => {
      provider = null;
      throw e;
    });
  }
  return provider;
}

export type ChainSession = { identity: string; expires: number; nextSeq: number };

/** Reads a session from the login realm, or null if the key has none. */
export async function readSession(pubHex: string): Promise<ChainSession | null> {
  const p = await getProvider();
  const r = parseEval(await p.evaluateExpression(REALMS.login, `SessionOf(${goString(pubHex)})`));
  if (r.length !== 4 || r[3].value !== true) return null;
  return { identity: String(r[0].value), expires: Number(r[1].value), nextSeq: Number(r[2].value) };
}

const statusCache = new Map<string, { at: number; status: string }>();

/** "active", or why the key registry refuses kid. Cached for 60 s. */
export async function keyStatus(kid: string): Promise<string> {
  const hit = statusCache.get(kid);
  if (hit && Date.now() - hit.at < 60_000) return hit.status;
  const p = await getProvider();
  const r = parseEval(await p.evaluateExpression(REALMS.keys, `Status(${goString(kid)})`));
  const status = String(r[0]?.value ?? "unknown");
  statusCache.set(kid, { at: Date.now(), status });
  if (statusCache.size > 64) statusCache.delete(statusCache.keys().next().value!);
  return status;
}

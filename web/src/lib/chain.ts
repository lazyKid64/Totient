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

export type PollView = { id: number; question: string; options: string[]; counts: number[]; closes: number; open: boolean };

async function evalPoll(expr: string) {
  const p = await getProvider();
  return parseEval(await p.evaluateExpression(REALMS.poll, expr));
}

/** Reads every poll, newest first. */
export async function readPolls(): Promise<PollView[]> {
  const n = Number((await evalPoll("Count()"))[0]?.value ?? 0);
  const ids = Array.from({ length: Math.min(n, 50) }, (_, i) => n - i);
  return Promise.all(ids.map(readPoll));
}

export async function readPoll(id: number): Promise<PollView> {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("bad poll id");
  const raw = String((await evalPoll(`JSON(${id})`))[0]?.value ?? "");
  return JSON.parse(raw) as PollView;
}

export async function hasVoted(id: number, identity: string): Promise<boolean> {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("bad poll id");
  return (await evalPoll(`HasVoted(${id}, ${goString(identity)})`))[0]?.value === true;
}

export type LabView = {
  chain: string;
  labNow: number;
  runs: number;
  forgeries: number;
  attacks: { id: number; name: string; what: string; expect: string; last: string; height: number; runs: number; ok: boolean | null }[];
};

export async function readLab(): Promise<LabView> {
  const p = await getProvider();
  return JSON.parse(String(parseEval(await p.evaluateExpression(REALMS.lab, "JSON()"))[0]?.value ?? "")) as LabView;
}

export type KeysView = {
  admin: string;
  threshold: number;
  delay: number;
  lifetime: number;
  now: number;
  attesters: string[];
  keys: { kid: string; status: string; approvals: number; proposedAt: number; activeFrom: number; expires: number }[];
  events: string[];
};

export async function readKeys(): Promise<KeysView> {
  const p = await getProvider();
  return JSON.parse(String(parseEval(await p.evaluateExpression(REALMS.keys, "JSON()"))[0]?.value ?? "")) as KeysView;
}

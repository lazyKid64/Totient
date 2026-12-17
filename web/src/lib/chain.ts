import "server-only";
import { GnoJSONRPCProvider } from "@gnolang/gno-js-client";
import { ACCOUNT_ENABLED, REALMS, RPC_URL, VERSION } from "./config";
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

/** The wallet linked to identity, if any (login realm AddressOf). */
export async function addressOf(identity: string): Promise<string | null> {
  const p = await getProvider();
  const r = parseEval(await p.evaluateExpression(REALMS.login, `AddressOf(${goString(identity)})`));
  return r[1]?.value === true ? String(r[0].value) : null;
}

/** The guestbook entry signed by identity, if any. */
export async function guestbookEntry(identity: string): Promise<string | null> {
  const p = await getProvider();
  const r = parseEval(await p.evaluateExpression(REALMS.guestbook, `Entry(${goString(identity)})`));
  return r[1]?.value === true ? String(r[0].value) : null;
}

export type GuestbookView = { count: number; entries: { id: string; message: string }[] };

/** The guestbook's entries, read from its Render output ("- `id…` message"). */
export async function readGuestbook(): Promise<GuestbookView> {
  const p = await getProvider();
  const count = Number(parseEval(await p.evaluateExpression(REALMS.guestbook, "Count()"))[0]?.value ?? 0);
  if (VERSION === "v2") {
    // guestbook/v2 lists entries as JSON, newest first.
    const raw = String(parseEval(await p.evaluateExpression(REALMS.guestbook, "JSON(0, 100)"))[0]?.value ?? "[]");
    const list = JSON.parse(raw) as { identity: string; message: string }[];
    return { count, entries: list.map((e) => ({ id: e.identity.slice(0, 12), message: e.message })) };
  }
  const md = await p.getRenderOutput(REALMS.guestbook, "");
  const entries = [];
  for (const line of md.split("\n")) {
    const m = /^- `([0-9a-f]{12})…` (.*)$/.exec(line);
    if (m) {
      entries.push({
        id: m[1],
        message: m[2]
          .replace(/\\([|`])/g, "$1")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">"),
      });
    }
  }
  return { count, entries };
}

export type AccountStatsView = {
  maxBalance: number;
  maxSessionSpend: number;
  maxTotalEscrow: number;
  minDeposit: number;
  minSend: number;
  totalEscrowed: number;
  accounts: number;
  deposits: number;
  sends: number;
  transfers: number;
  /** Claim links (account v2 and later). */
  openClaims?: number;
  claimsMade?: number;
  claimsDone?: number;
};

async function evalAccount(expr: string) {
  if (!ACCOUNT_ENABLED) throw new Error("Totient Account is not enabled on this deployment");
  const p = await getProvider();
  return parseEval(await p.evaluateExpression(REALMS.account, expr));
}

export async function readAccountStats(): Promise<AccountStatsView> {
  const raw = String((await evalAccount("Stats()"))[0]?.value ?? "");
  return JSON.parse(raw) as AccountStatsView;
}

export async function accountBalanceOf(identity: string): Promise<number> {
  if (!/^[0-9a-f]{64}$/.test(identity)) throw new Error("bad identity");
  return Number((await evalAccount(`BalanceOf(${goString(identity)})`))[0]?.value ?? 0);
}

export async function accountSessionSpent(sessionPubHex: string): Promise<number> {
  if (!/^[0-9a-f]{64}$/.test(sessionPubHex)) throw new Error("bad session key");
  return Number((await evalAccount(`SessionSpentOf(${goString(sessionPubHex)})`))[0]?.value ?? 0);
}

export type ClaimView = { status: "open" | "expired"; amount: number; sender: string; expires: number } | { status: "used" | "none" };

/** What the chain knows about a claim link (account realm ClaimInfo). */
export async function claimInfo(linkPub: string): Promise<ClaimView> {
  if (!/^[0-9a-f]{64}$/.test(linkPub)) throw new Error("bad link key");
  return JSON.parse(String((await evalAccount(`ClaimInfo(${goString(linkPub)})`))[0]?.value ?? "")) as ClaimView;
}

/** The open claim links of a sender (an identity or a g1 address). */
export async function claimsBy(sender: string): Promise<string[]> {
  if (!/^([0-9a-f]{64}|g1[02-9ac-hj-np-z]{38})$/.test(sender)) throw new Error("bad sender");
  return JSON.parse(String((await evalAccount(`ClaimsBy(${goString(sender)})`))[0]?.value ?? "[]")) as string[];
}

/** The Google identity linked to wallet addr, if the link is current (login realm IdentityOf). */
export async function identityOfAddress(addr: string): Promise<string | null> {
  const p = await getProvider();
  const r = parseEval(await p.evaluateExpression(REALMS.login, `IdentityOf(${goString(addr)})`));
  return r[1]?.value === true ? String(r[0].value) : null;
}

/** Whether identity ever signed in (the login realm's identities tree), or
 *  null when this login realm does not keep one. */
export async function knownIdentity(identity: string): Promise<boolean | null> {
  const p = await getProvider();
  try {
    const r = parseEval(await p.evaluateExpression(REALMS.login, `identities.Has(${goString(identity)})`));
    return typeof r[0]?.value === "boolean" ? r[0].value : null;
  } catch {
    return null;
  }
}

export type LinkView = { wallet: string; linked: number; expires: number };

/** The wallet link of identity, expired or not (login realm LinkOf), or null. */
export async function linkOf(identity: string): Promise<LinkView | null> {
  const p = await getProvider();
  const r = parseEval(await p.evaluateExpression(REALMS.login, `LinkOf(${goString(identity)})`));
  if (r.length !== 4 || r[3].value !== true) return null;
  return { wallet: String(r[0].value), linked: Number(r[1].value), expires: Number(r[2].value) };
}

export type BuildView = {
  repository: string;
  repositoryID: string;
  name: string;
  digest: string;
  ref: string;
  sha: string;
  run: string;
  time: number;
};

/** The newest releases GitHub repositories recorded (repo realm JSON). */
export async function readBuilds(): Promise<BuildView[]> {
  const p = await getProvider();
  return JSON.parse(String(parseEval(await p.evaluateExpression(REALMS.repo, "JSON(50)"))[0]?.value ?? "[]")) as BuildView[];
}

export type BallotView = {
  id: number;
  org: string;
  question: string;
  options: string[];
  counts: number[];
  invites: number;
  root: string;
  creator: string;
  closes: number;
  open: boolean;
};

async function evalOrg(expr: string) {
  const p = await getProvider();
  return parseEval(await p.evaluateExpression(REALMS.org, expr))[0]?.value;
}

export async function readBallot(id: number): Promise<BallotView> {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("bad vote id");
  return JSON.parse(String(await evalOrg(`JSON(${id})`))) as BallotView;
}

/** The newest company votes, at most 20. */
export async function readBallots(): Promise<BallotView[]> {
  const n = Number((await evalOrg("Count()")) ?? 0);
  return Promise.all(Array.from({ length: Math.min(n, 20) }, (_, i) => readBallot(n - i)));
}

export const ballotCount = async () => Number((await evalOrg("Count()")) ?? 0);
export const ballotsOpenBy = async (identity: string) => Number(await evalOrg(`OpenBy(${goString(identity)})`));
export const ballotVoted = async (id: number, identity: string) => (await evalOrg(`HasVoted(${id}, ${goString(identity)})`)) === true;
export const inviteUsed = async (id: number, index: number) => (await evalOrg(`InviteUsed(${id}, ${index})`)) === true;

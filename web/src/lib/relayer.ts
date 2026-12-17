import "server-only";
import { GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { getProvider } from "./chain";
import { REALMS } from "./config";
import { FLOOR, once, withRelayerLock } from "./guard";

// The relayer signs and pays for MsgCall transactions on behalf of users who
// have no wallet. Its mnemonic comes only from the server environment
// (RELAYER_MNEMONIC); it is never sent to the browser or committed.

let wallet: Promise<GnoWallet> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function getWallet(): Promise<GnoWallet> {
  if (!wallet) {
    const m = process.env.RELAYER_MNEMONIC;
    if (!m) throw new Error("relayer is not configured (RELAYER_MNEMONIC is unset)");
    wallet = (async () => {
      let w: GnoWallet;
      try {
        w = await GnoWallet.fromMnemonic(m.trim().split(/\s+/).join(" "), {
          accountIndex: Number(process.env.RELAYER_ACCOUNT_INDEX ?? 0),
        });
      } catch {
        // Never echo the phrase; only say that it was refused.
        throw new Error("relayer key is invalid (RELAYER_MNEMONIC is not a valid phrase)");
      }
      w.connect(await getProvider());
      return w;
    })().catch((e) => {
      wallet = null;
      throw e;
    });
  }
  return wallet;
}

/** The fee for gasWanted at RELAYER_GAS_PRICE ugnot per 1,000 gas (onyx-1's
 *  minimum is 1), rounded up. A fee below gasWanted x price is refused. */
export function feeFor(gasWanted: number, price = Number(process.env.RELAYER_GAS_PRICE ?? 1)): string {
  if (!Number.isFinite(price) || price <= 0) throw new Error("RELAYER_GAS_PRICE must be a positive number");
  return `${Math.ceil((gasWanted * price) / 1000)}ugnot`;
}

export type RelayResult = { hash: string; height: number; gasUsed: number; data: string };
export type RelayOutcome = RelayResult & { ok: boolean; log: string };

/** Submits one MsgCall and waits for the block, reporting a refused
 *  transaction instead of throwing (for the "try to break it" demos). Calls
 *  run one at a time, in this process and (through a Redis lock) across
 *  server instances, so the relayer's account sequence never collides. */
export function relayAttempt(pkgPath: string, fn: string, args: string[], gasWanted: number): Promise<RelayOutcome> {
  const run = async (): Promise<RelayOutcome> => {
    const w = await getWallet();
    const fee = { gas_wanted: BigInt(gasWanted), gas_fee: feeFor(gasWanted) };
    let r;
    try {
      r = await w.callMethod(pkgPath, fn, args, TransactionEndpoint.BROADCAST_TX_COMMIT, undefined, undefined, fee);
    } catch (e) {
      // The client throws on a refused transaction; the node's log (with the
      // realm's panic message) is on the error.
      const log = (e as { log?: unknown }).log;
      if (typeof log === "string" && log)
        return { ok: false, log: `${(e as Error).message}\n${log}`, hash: "", height: 0, gasUsed: 0, data: "" };
      throw e;
    }
    const err = r.check_tx?.ResponseBase?.Error ?? r.deliver_tx?.ResponseBase?.Error;
    const raw = r.deliver_tx?.ResponseBase?.Data ?? "";
    return {
      ok: !err,
      log: err ? r.deliver_tx?.ResponseBase?.Log || r.check_tx?.ResponseBase?.Log || "transaction failed" : "",
      hash: r.hash,
      height: Number(r.height),
      gasUsed: Number(r.deliver_tx?.GasUsed ?? 0),
      data: raw ? Buffer.from(raw, "base64").toString("utf8") : "",
    };
  };
  const locked = () => withRelayerLock(run);
  const next = queue.then(locked, locked);
  queue = next.catch(() => undefined);
  return next;
}

/** Like relayAttempt, but throws the node's log when the chain refuses. */
export async function relayCall(pkgPath: string, fn: string, args: string[], gasWanted: number): Promise<RelayResult> {
  const r = await relayAttempt(pkgPath, fn, args, gasWanted);
  if (!r.ok) throw new Error(r.log);
  return { hash: r.hash, height: r.height, gasUsed: r.gasUsed, data: r.data };
}

let info: { at: number; v: { address: string; balance: number } } | null = null;

/** The relayer's address and ugnot balance (cached 30 s), shown so users can
 *  see who pays for their transactions. */
export async function relayerInfo(): Promise<{ address: string; balance: number }> {
  if (info && Date.now() - info.at < 30_000) return info.v;
  const w = await getWallet();
  const v = { address: await w.getAddress(), balance: await w.getBalance("ugnot") };
  info = { at: Date.now(), v };
  return v;
}

// Each sign-in locks about 1.2 GNOT of storage deposit until its session
// expires. Whoever calls Prune then gets it back. A sign-in prunes too, but
// not once the balance has passed the floor, so the relayer does it here.
// Measured 51M gas for a login that deleted 8 entries, so 8 per Prune fits.
const PRUNE_GAS = 80_000_000;

/** The relayer's balance. Close to the floor, it first clears expired
 *  sign-ins to take their deposits back, at most once every 5 minutes. */
export async function spendableBalance(): Promise<number> {
  const { balance } = await relayerInfo();
  if (balance >= FLOOR + 2_000_000 || !(await once("prune", 300))) return balance;
  try {
    await relayCall(REALMS.login, "Prune", ["8"], PRUNE_GAS);
  } catch {
    return balance; // nothing was reclaimed
  }
  info = null;
  return (await relayerInfo()).balance;
}

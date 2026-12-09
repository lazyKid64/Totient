import "server-only";
import { GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { getProvider } from "./chain";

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
      const w = await GnoWallet.fromMnemonic(m.trim(), { accountIndex: Number(process.env.RELAYER_ACCOUNT_INDEX ?? 0) });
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

/** Submits one MsgCall and waits for the block. Calls run one at a time so
 *  the relayer's account sequence never collides. */
export function relayCall(pkgPath: string, fn: string, args: string[], gasWanted: number): Promise<RelayResult> {
  const run = async (): Promise<RelayResult> => {
    const w = await getWallet();
    const fee = { gas_wanted: BigInt(gasWanted), gas_fee: feeFor(gasWanted) };
    const r = await w.callMethod(pkgPath, fn, args, TransactionEndpoint.BROADCAST_TX_COMMIT, undefined, undefined, fee);
    const err = r.check_tx?.ResponseBase?.Error ?? r.deliver_tx?.ResponseBase?.Error;
    if (err) {
      const log = r.deliver_tx?.ResponseBase?.Log || r.check_tx?.ResponseBase?.Log || "transaction failed";
      throw new Error(log);
    }
    const raw = r.deliver_tx?.ResponseBase?.Data ?? "";
    return {
      hash: r.hash,
      height: Number(r.height),
      gasUsed: Number(r.deliver_tx?.GasUsed ?? 0),
      data: raw ? Buffer.from(raw, "base64").toString("utf8") : "",
    };
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

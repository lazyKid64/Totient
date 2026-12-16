// A Totient Account's history, rebuilt from the events the account realm
// emits. The events come from a public indexer, so nothing here trusts their
// shape: anything that does not parse exactly is left out.

export type HistoryKind = "deposit" | "send" | "withdraw" | "paid" | "received" | "gift-made" | "gift-claimed" | "gift-returned";

export type HistoryRow = {
  kind: HistoryKind;
  /** ugnot */
  amount: number;
  /** What the account's balance did. */
  direction: "in" | "out";
  /** The other side: a g1 address, a Google identity, or a gift link's public key. */
  party: string;
  partyKind: "address" | "identity" | "link";
  height: number;
  tx: string;
  /** Block time in ms; null when the indexer did not give one. */
  time: number | null;
};

export type IndexedTx = {
  hash?: unknown;
  block_height?: unknown;
  response?: { events?: unknown } | null;
};

const ID_RE = /^[0-9a-f]{64}$/;
const G1_RE = /^g1[02-9ac-hj-np-z]{38}$/;
const HASH_RE = /^[A-Za-z0-9+/]{43}=$/;

type Parsed = Pick<HistoryRow, "kind" | "amount" | "direction" | "party" | "partyKind">;

function parseEvent(e: unknown, realm: string, identity: string): Parsed | null {
  const ev = e as { type?: unknown; pkg_path?: unknown; attrs?: unknown } | null;
  // Any realm can emit an event with the same name, so the path must match.
  if (!ev || ev.pkg_path !== realm || !Array.isArray(ev.attrs)) return null;
  const a = new Map<string, string>();
  for (const x of ev.attrs as { key?: unknown; value?: unknown }[]) {
    if (typeof x?.key === "string" && typeof x.value === "string") a.set(x.key, x.value);
  }
  const raw = a.get("amount") ?? "";
  const amount = /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(amount)) return null;

  const row = (kind: HistoryKind, direction: "in" | "out", partyKind: HistoryRow["partyKind"], party: string | undefined): Parsed | null =>
    party && (partyKind === "address" ? G1_RE : ID_RE).test(party) ? { kind, amount, direction, party, partyKind } : null;

  switch (ev.type) {
    case "AccountDeposit":
      return a.get("identity") === identity ? row("deposit", "in", "address", a.get("from")) : null;
    case "AccountSend":
      return a.get("identity") === identity ? row("send", "out", "address", a.get("to")) : null;
    case "AccountWithdraw":
      return a.get("identity") === identity ? row("withdraw", "out", "address", a.get("to")) : null;
    case "AccountTransfer":
      if (a.get("from") === identity) return row("paid", "out", "identity", a.get("to"));
      return a.get("to") === identity ? row("received", "in", "identity", a.get("from")) : null;
    case "ClaimCreated":
      return a.get("from") === identity ? row("gift-made", "out", "link", a.get("link")) : null;
    case "ClaimClaimed":
      return a.get("identity") === identity ? row("gift-claimed", "in", "link", a.get("link")) : null;
    case "ClaimCancelled":
      return a.get("to") === identity ? row("gift-returned", "in", "link", a.get("link")) : null;
    default:
      return null;
  }
}

/** Every movement of one identity's balance in these transactions, newest first. */
export function parseHistory(txs: IndexedTx[], realm: string, identity: string): HistoryRow[] {
  const rows: HistoryRow[] = [];
  for (const tx of txs) {
    const height = tx?.block_height;
    const hash = tx?.hash;
    const events = tx?.response?.events;
    if (typeof height !== "number" || !Number.isSafeInteger(height) || height <= 0) continue;
    if (typeof hash !== "string" || !HASH_RE.test(hash) || !Array.isArray(events)) continue;
    for (const e of events) {
      const p = parseEvent(e, realm, identity);
      if (p) rows.push({ ...p, height, tx: hash, time: null });
    }
  }
  return rows.sort((x, y) => y.height - x.height);
}

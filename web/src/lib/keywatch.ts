// Classifies the key watcher rows (see app/api/keywatch).

export type WatchRow = {
  kid: string;
  google: boolean;
  chain: string; // registry status, or "missing"
  verdict: "match" | "pending" | "missing" | "mismatch" | "unknown" | "unlisted" | "inactive";
  activeFrom?: number;
};

export type WatchSummary = "in-sync" | "gap" | "unlisted" | "mismatch";

/** A registry key that Google does not publish right now. Attesters only add
 *  keys Google publishes, so one still waiting out its delay is an alarm: it
 *  can be revoked before it activates. An active one is usually a key Google
 *  rotated out, but the chain cannot tell that from a key Google never had. */
export function chainOnlyRow(k: { kid: string; status: string; activeFrom?: number }): WatchRow {
  const verdict = k.status === "active" ? "unlisted" : k.status.includes("delay") || k.status.includes("approval") ? "unknown" : "inactive";
  return { kid: k.kid, google: false, chain: k.status, verdict, activeFrom: k.activeFrom };
}

export function summarize(rows: WatchRow[]): WatchSummary {
  if (rows.some((r) => r.verdict === "mismatch" || r.verdict === "unknown")) return "mismatch";
  if (rows.some((r) => r.google && r.verdict !== "match")) return "gap";
  if (rows.some((r) => r.verdict === "unlisted")) return "unlisted";
  return "in-sync";
}

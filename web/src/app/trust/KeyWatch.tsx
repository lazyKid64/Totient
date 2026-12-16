"use client";

import { useEffect, useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import type { WatchRow, WatchSummary } from "@/lib/keywatch";

type Watch = { checkedAt: number; source: string; summary: WatchSummary; rows: WatchRow[] };

const VERDICT: Record<WatchRow["verdict"], [string, string]> = {
  match: ["ok", "on chain, modulus identical to Google's"],
  pending: ["", "approved, waiting out the public delay"],
  missing: ["bad", "published by Google, not on chain yet"],
  mismatch: ["bad", "ON CHAIN WITH A DIFFERENT MODULUS"],
  unknown: ["bad", "NOT PUBLISHED BY GOOGLE, yet waiting to activate: attesters should revoke it"],
  unlisted: ["warn", "usable on chain, but Google does not publish it now (rotated out, or never Google's)"],
  inactive: ["muted", "not usable on chain"],
};

const HEAD: Record<Watch["summary"], string> = {
  "in-sync": "✓ Every key Google publishes is on chain, byte for byte",
  gap: "Google published a key the chain does not serve yet",
  unlisted: "Every Google key is on chain; the chain also serves a key Google no longer publishes",
  mismatch: "✗ The registry holds a key that is not Google's",
};

function until(t: number) {
  const s = t - Math.floor(Date.now() / 1000);
  if (s <= 0) return "";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return ` · usable in ${h ? `${h} h ` : ""}${m} min`;
}

/** Live comparison of Google's published keys with the on-chain registry. */
export default function KeyWatch() {
  const [w, setW] = useState<Watch | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const load = () =>
      fetch("/api/keywatch")
        .then((r) => r.json())
        .then((b) => (b?.ok ? (setW(b), setErr(null)) : setErr(b?.error ?? "Could not run the key watcher.")))
        .catch(() => setErr("Could not run the key watcher."));
    void load();
    const t = setInterval(() => {
      if (!document.hidden) void load();
    }, 60_000);
    return () => clearInterval(t);
  }, []);

  return (
    <BorderBeam className="grid min-w-0 rounded-2xl" speed={7} delay={-3} length={12}>
      <section className="card" aria-labelledby="watch-title">
        <h2 id="watch-title" className="hd" style={{ fontSize: 20, margin: "0 0 6px" }}>
          Key watcher
        </h2>
        <p className="muted" style={{ margin: "0 0 12px" }}>
          Every minute, Google&apos;s published key list is compared with the keys the registry serves. A key Google does not publish shows
          up here in public: as an alarm while it waits out its delay, and as a warning once it is active.
        </p>
        {err && <p className="notice err">{err}</p>}
        {!w && !err && <p className="muted">Comparing…</p>}
        {w && (
          <>
            <p className={w.summary === "in-sync" ? "ok" : "bad"} style={{ margin: "0 0 8px", fontWeight: 600 }}>
              {HEAD[w.summary]}
            </p>
            <ul className="checks" aria-label="Google keys compared with the registry">
              {w.rows.map((r) => {
                const [cls, text] = VERDICT[r.verdict];
                return (
                  <li key={r.kid}>
                    <span className={cls}>
                      {r.verdict === "match"
                        ? "✓"
                        : ["mismatch", "missing", "unknown"].includes(r.verdict)
                          ? "✗"
                          : r.verdict === "unlisted"
                            ? "!"
                            : "·"}
                    </span>
                    <span className="rule">{r.google ? "Google" : "chain"}</span>
                    <span>
                      <span className="mono">{r.kid.slice(0, 16)}…</span>
                      <span className="val">
                        {text}
                        {(r.verdict === "pending" || r.verdict === "unknown") && r.activeFrom ? until(r.activeFrom) : ""}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="muted" style={{ margin: "10px 0 0", fontSize: 13 }}>
              Checked {new Date(w.checkedAt * 1000).toLocaleTimeString()} against {w.source}
            </p>
          </>
        )}
      </section>
    </BorderBeam>
  );
}

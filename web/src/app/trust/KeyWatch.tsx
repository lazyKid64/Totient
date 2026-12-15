"use client";

import { useEffect, useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import type { WatchRow } from "@/app/api/keywatch/route";

type Watch = { checkedAt: number; source: string; summary: "in-sync" | "gap" | "mismatch"; rows: WatchRow[] };

const VERDICT: Record<WatchRow["verdict"], [string, string]> = {
  match: ["ok", "on chain, modulus identical to Google's"],
  pending: ["", "approved, waiting out the public delay"],
  missing: ["bad", "published by Google, not on chain yet"],
  mismatch: ["bad", "ON CHAIN WITH A DIFFERENT MODULUS"],
  retired: ["muted", "Google no longer publishes it; it expires on chain by itself"],
  inactive: ["muted", "not usable on chain"],
};

const HEAD: Record<Watch["summary"], string> = {
  "in-sync": "✓ Every key Google publishes is on chain, byte for byte",
  gap: "Google published a key the chain does not serve yet",
  mismatch: "✗ A key on chain differs from Google's",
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
          Every minute, Google&apos;s published key list is compared with the keys the registry serves. A fake key would show up here as a
          mismatch, in public, during its delay.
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
                      {r.verdict === "match" ? "✓" : r.verdict === "mismatch" || r.verdict === "missing" ? "✗" : "·"}
                    </span>
                    <span className="rule">{r.google ? "Google" : "chain"}</span>
                    <span>
                      <span className="mono">{r.kid.slice(0, 16)}…</span>
                      <span className="val">
                        {text}
                        {r.verdict === "pending" && r.activeFrom ? until(r.activeFrom) : ""}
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

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fmtGnot } from "@/lib/gnot";
import type { HistoryKind, HistoryRow } from "@/lib/history";
import { loadActive, SESSION_EVENT } from "@/lib/session";
import Button from "@/components/ui/button";
import { ACCOUNT_EVENT } from "./GiftLinks";

/** Fired after a deposit, payment or withdrawal from this page. */
export const MOVED_EVENT = "totient:moved";
/** The indexer needs a few seconds to see a new block. */
const INDEXER_LAG_MS = 5000;

const LABEL: Record<HistoryKind, string> = {
  deposit: "Deposit",
  send: "Sent to a wallet",
  withdraw: "Withdrawn with a wallet",
  paid: "Paid a Google ID",
  received: "Received from a Google ID",
  "gift-made": "Gift link made",
  "gift-claimed": "Gift claimed",
  "gift-returned": "Gift taken back",
};
const PARTY = { address: "", identity: "ID ", link: "link " } as const;

type Page = { rows: HistoryRow[]; next: number | null };

/** Every movement of the signed-in account, read from the realm's events. */
export default function History() {
  const [identity, setIdentity] = useState<string | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Only the newest request may change the list.
  const latest = useRef(0);

  const load = useCallback(async (id: string, before?: number) => {
    const me = ++latest.current;
    setBusy(true);
    const r = await fetch(`/api/account/history?id=${id}${before ? `&before=${before}` : ""}`)
      .then((x) => x.json())
      .catch(() => null);
    if (me !== latest.current) return;
    setBusy(false);
    if (!r?.ok) return setError(r?.error ?? "The history service is not answering.");
    setError(null);
    setPage((old) => ({ rows: before && old ? [...old.rows, ...r.rows] : r.rows, next: r.next }));
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      const id = loadActive()?.identity ?? null;
      setIdentity(id);
      setPage(null);
      setError(null);
      if (id) void load(id);
      else latest.current++;
    };
    const moved = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const id = loadActive()?.identity;
        if (id) void load(id);
      }, INDEXER_LAG_MS);
    };
    const first = setTimeout(sync, 0);
    window.addEventListener(SESSION_EVENT, sync);
    window.addEventListener(ACCOUNT_EVENT, moved);
    window.addEventListener(MOVED_EVENT, moved);
    return () => {
      clearTimeout(first);
      clearTimeout(timer);
      window.removeEventListener(SESSION_EVENT, sync);
      window.removeEventListener(ACCOUNT_EVENT, moved);
      window.removeEventListener(MOVED_EVENT, moved);
    };
  }, [load]);

  if (!identity) return null;

  return (
    <section className="card" aria-labelledby="hist-title">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h2 id="hist-title" className="hd" style={{ fontSize: 22, margin: 0 }}>
          History
        </h2>
        <Button variant="dark" size="sm" disabled={busy} onClick={() => void load(identity)}>
          {busy ? "Loading…" : "Refresh"}
        </Button>
      </div>
      <div aria-live="polite">
        {error && (
          <p className="notice err" style={{ margin: "16px 0 0" }}>
            {error} Your balance is safe and is read from the chain separately. Try again in a minute.
          </p>
        )}
        {!page && !error && (
          <p className="muted" style={{ margin: "16px 0 0" }}>
            Reading your history…
          </p>
        )}
        {page && page.rows.length === 0 && !error && (
          <p className="muted" style={{ margin: "16px 0 0" }}>
            Nothing yet. Deposits, payments and gifts will show here a few seconds after they land on chain.
          </p>
        )}
      </div>
      {page && page.rows.length > 0 && (
        <ol className="hist">
          {page.rows.map((r) => (
            <li key={`${r.tx}${r.kind}${r.party}`}>
              <span className="hist__what">
                <b>{LABEL[r.kind]}</b>
                <span className="mono muted" title={r.party}>
                  {PARTY[r.partyKind]}
                  {r.party.slice(0, 10)}…{r.party.slice(-6)}
                </span>
              </span>
              <span className="hist__when muted">
                {r.time !== null && (
                  <time dateTime={new Date(r.time).toISOString()}>
                    {new Date(r.time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                  </time>
                )}
                <span title={`Transaction ${r.tx}`}>block {r.height.toLocaleString("en-US")}</span>
              </span>
              <span className={`hist__amt${r.direction === "in" ? " ok" : ""}`}>
                {r.direction === "in" ? "+" : "−"}
                {fmtGnot(r.amount)}
              </span>
            </li>
          ))}
        </ol>
      )}
      {page?.next && (
        <Button variant="dark" style={{ width: "100%", marginTop: 16 }} disabled={busy} onClick={() => void load(identity, page.next!)}>
          Show older
        </Button>
      )}
      <p className="muted" style={{ fontSize: 13, margin: "16px 0 0" }}>
        Read from the account realm&apos;s public events through Gno&apos;s transaction indexer. Like everything on chain, anyone can see
        it.
      </p>
    </section>
  );
}

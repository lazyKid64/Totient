"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { promptAlertFromError } from "@/lib/alert";
import { ACCOUNT_ENABLED, REALMS, realmUrl } from "@/lib/config";
import { sendAccountAction, transferAccountAction } from "@/lib/encoding";
import { fmtGnot, parseGnotToUgnot } from "@/lib/gnot";
import { type Active, loadActive, SESSION_EVENT, signAction } from "@/lib/session";
import RelayerStrip from "@/components/RelayerStrip";
import SignedBytes from "@/components/SignedBytes";
import { ACCOUNT_EVENT } from "./GiftLinks";
import { BorderBeam } from "@/components/ui/border-beam";

type Stats = {
  maxBalance: number;
  maxSessionSpend: number;
  maxTotalEscrow?: number;
  minDeposit: number;
  minSend: number;
  totalEscrowed: number;
  accounts: number;
  deposits: number;
  sends: number;
  transfers: number;
};

type Adena = {
  AddEstablish(name: string): Promise<unknown>;
  GetAccount(): Promise<{ data?: { address?: string } }>;
  DoContract(tx: unknown): Promise<{ status?: string; message?: string }>;
};

type Note = { kind: "ok" | "err"; text: string };
type Trace = { action: string; seq: number; sig: string };

export default function AccountClient() {
  const [session, setSession] = useState<Active | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [sessionSpent, setSessionSpent] = useState<number | null>(null);
  const [readFailed, setReadFailed] = useState(false);

  const [depositTo, setDepositTo] = useState("");
  const [depositAmt, setDepositAmt] = useState("0.25");
  const [mode, setMode] = useState<"send" | "transfer" | "withdraw">("send");
  const [recipient, setRecipient] = useState("");
  const [sendAmt, setSendAmt] = useState("0.1");

  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [trace, setTrace] = useState<Trace | null>(null);

  const refresh = useCallback(async (active: Active | null) => {
    if (!ACCOUNT_ENABLED) return;
    const qs = new URLSearchParams();
    if (active?.identity) qs.set("id", active.identity);
    if (active?.pub) qs.set("pub", active.pub);
    const b = await fetch(`/api/account?${qs.toString()}`)
      .then((r) => r.json())
      .catch(() => null);
    // A failed read shows as "unavailable", never as an old or zero balance.
    setReadFailed(!b?.ok);
    if (b?.ok) setStats(b.stats);
    setBalance(b?.ok && typeof b.balance === "number" ? b.balance : null);
    setSessionSpent(b?.ok && typeof b.sessionSpent === "number" ? b.sessionSpent : null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const toParam = new URLSearchParams(window.location.search).get("to")?.trim().toLowerCase() ?? "";
    const hasShareTo = /^[0-9a-f]{64}$/.test(toParam);
    const sync = () => {
      const a = loadActive();
      setSession(a);
      if (a && !hasShareTo) setDepositTo((cur) => cur || a.identity);
      void refresh(a);
    };
    const init = async () => {
      await Promise.resolve();
      if (cancelled) return;
      if (hasShareTo) setDepositTo(toParam);
      sync();
    };
    void init();
    window.addEventListener(SESSION_EVENT, sync);
    window.addEventListener(ACCOUNT_EVENT, sync);
    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_EVENT, sync);
      window.removeEventListener(ACCOUNT_EVENT, sync);
    };
  }, [refresh]);

  if (!ACCOUNT_ENABLED) {
    return (
      <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={6} length={12}>
        <section className="card">
          <h2 className="hd" style={{ fontSize: 22, margin: "0 0 8px" }}>
            Totient Account is staged for rollout
          </h2>
          <p className="muted" style={{ margin: "0 0 16px" }}>
            This standalone escrow realm (<span className="mono">totient/account</span>) is disabled on this environment (
            <span className="mono">NEXT_PUBLIC_ACCOUNT_REALM</span> is unset) while the core <span className="mono">totient/v2</span>{" "}
            deployment stays active.
          </p>
          <Link className="btn primary" href="/app">
            Back to Sign In
          </Link>
        </section>
      </BorderBeam>
    );
  }

  const copyShareLink = async () => {
    if (!session) return;
    const url = `${window.location.origin}/account?to=${session.identity}`;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const depositWithAdena = async () => {
    const id = depositTo.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(id)) {
      const msg = "Enter a valid 64-character lowercase hex Google identity.";
      promptAlertFromError(msg, "Invalid identity");
      return setNote({ kind: "err", text: msg });
    }
    const ugnot = parseGnotToUgnot(depositAmt);
    if (!ugnot || ugnot < 50_000 || ugnot > 5_000_000) {
      const msg = "Deposit must be between 0.05 GNOT and 5 GNOT.";
      promptAlertFromError(msg, "Invalid deposit amount");
      return setNote({ kind: "err", text: msg });
    }
    if (stats?.maxTotalEscrow && ugnot > stats.maxTotalEscrow - stats.totalEscrowed) {
      const room = Math.max(0, stats.maxTotalEscrow - stats.totalEscrowed);
      const msg = `Totient Account holds at most ${fmtGnot(stats.maxTotalEscrow)} in total. Room left: ${fmtGnot(room)}.`;
      promptAlertFromError(msg, "Realm cap reached");
      return setNote({ kind: "err", text: msg });
    }
    const adena = (window as unknown as { adena?: Adena }).adena;
    if (!adena) {
      const msg = "Adena wallet not found in this browser.";
      promptAlertFromError(msg, "Adena wallet not found");
      return setNote({ kind: "err", text: msg });
    }
    setBusy(true);
    setNote(null);
    setTrace(null);
    try {
      // Coins sent to an identity nobody owns would stay locked, so check that
      // this Google account has signed in on chain before asking Adena to sign.
      const check = await fetch(`/api/account?id=${id}`)
        .then((r) => r.json())
        .catch(() => null);
      if (check?.known === false) {
        throw new Error(
          "No Google account with this identity has ever signed in to Totient, so a deposit could never be spent. Check the identity or the share link.",
        );
      }
      if (check?.known !== true) {
        throw new Error("Could not check on chain that this identity exists, so nothing was sent. Try again in a minute.");
      }
      await adena.AddEstablish("Totient");
      const addr = (await adena.GetAccount())?.data?.address;
      if (!addr) throw new Error("Adena did not return an address.");
      const res = await adena.DoContract({
        messages: [
          {
            type: "/vm.m_call",
            value: { caller: addr, send: `${ugnot}ugnot`, pkg_path: REALMS.account, func: "Deposit", args: [id] },
          },
        ],
        gasFee: 50000,
        gasWanted: 25000000,
      });
      if (res?.status !== "success") throw new Error(res?.message ?? "The wallet did not send the transaction.");
      setNote({ kind: "ok", text: `Deposited ${fmtGnot(ugnot)} into Totient identity ${id.slice(0, 12)}….` });
      await refresh(loadActive());
    } catch (e) {
      const msg = (e as Error).message;
      setNote({ kind: "err", text: msg });
      promptAlertFromError(msg, "Deposit reverted");
    } finally {
      setBusy(false);
    }
  };

  const submitOut = async () => {
    const s = loadActive();
    if (mode !== "withdraw" && !s) return setSession(null);
    const ugnot = parseGnotToUgnot(sendAmt);
    if (!ugnot || ugnot < 1_000) {
      const msg = "Minimum send/withdraw amount is 0.001 GNOT (1000 ugnot).";
      promptAlertFromError(msg, "Invalid amount");
      return setNote({ kind: "err", text: msg });
    }
    const target = mode === "transfer" ? recipient.trim().toLowerCase() : recipient.trim();
    if (mode === "transfer") {
      if (!/^[0-9a-f]{64}$/.test(target)) {
        const msg = "Target Google identity must be 64 lowercase hex characters.";
        promptAlertFromError(msg, "Invalid recipient");
        return setNote({ kind: "err", text: msg });
      }
    } else if (!/^g1[02-9ac-hj-np-z]{38}$/.test(target)) {
      const msg = "Target must be a valid g1... Gno address.";
      promptAlertFromError(msg, "Invalid recipient");
      return setNote({ kind: "err", text: msg });
    }

    setBusy(true);
    setNote(null);
    setTrace(null);
    try {
      if (mode === "withdraw") {
        const adena = (window as unknown as { adena?: Adena }).adena;
        if (!adena) throw new Error("Adena wallet not found in this browser.");
        await adena.AddEstablish("Totient");
        const addr = (await adena.GetAccount())?.data?.address;
        if (!addr) throw new Error("Adena did not return an address.");
        const res = await adena.DoContract({
          messages: [
            {
              type: "/vm.m_call",
              value: { caller: addr, send: "", pkg_path: REALMS.account, func: "WithdrawWithWallet", args: [target, String(ugnot)] },
            },
          ],
          gasFee: 50000,
          gasWanted: 25000000,
        });
        if (res?.status !== "success") throw new Error(res?.message ?? "The wallet did not send the transaction.");
        setNote({ kind: "ok", text: `Withdrew ${fmtGnot(ugnot)} to ${target} via your linked Adena wallet.` });
        await refresh(loadActive());
        return;
      }

      if (!s) throw new Error("Sign in with Google to send from a browser session.");
      const q = await fetch(`/api/session?pub=${s.pub}`).then((r) => r.json());
      if (!q?.ok || !q.session) throw new Error("Your session is not on chain any more. Sign in again.");
      const seq: number = q.session.nextSeq;
      const action = mode === "send" ? sendAccountAction(target, ugnot) : transferAccountAction(target, ugnot);
      const sig = await signAction(s, REALMS.account, action, seq);
      setTrace({ action, seq, sig });
      const r = await fetch("/api/account", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode, to: target, amount: ugnot, sessionPub: s.pub, seq, sig }),
      }).then((x) => x.json());
      if (!r?.ok) throw new Error(r?.error ?? "Transfer failed.");
      setNote({
        kind: "ok",
        text: `${mode === "send" ? "Sent" : "Transferred"} ${fmtGnot(ugnot)} in block ${r.height.toLocaleString()} for ${r.gasUsed.toLocaleString()} gas, with no wallet.`,
      });
      await refresh(s);
    } catch (e) {
      const msg = (e as Error).message;
      setNote({ kind: "err", text: msg });
      promptAlertFromError(msg, "Account transfer reverted");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <p className="notice">
        <strong>Hard security caps:</strong> Balances are capped at <strong>5 GNOT</strong> per Google identity and <strong>2 GNOT</strong>{" "}
        per 1-hour browser session, with <strong>25 GNOT</strong> in the whole realm, because the team still holds all three{" "}
        <span className="mono">keys/v2</span> attester keys and could theoretically forge a login after the public delay. This is an
        unaudited beta: if the key registry is paused, nothing can move until two attesters unpause it, and if you lose your Google account
        only a linked wallet can still withdraw. Keep small amounts here.
      </p>

      <div className="grid2">
        <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={6} length={12}>
          <section className="card" aria-labelledby="acc-bal">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
              <h2 id="acc-bal" className="hd" style={{ fontSize: 22, margin: "0 0 10px" }}>
                Your Totient Account
              </h2>
              <a
                href={realmUrl(REALMS.account)}
                target="_blank"
                rel="noreferrer"
                className="muted"
                style={{ fontSize: 13, textDecoration: "underline" }}
              >
                view on gnoweb
              </a>
            </div>
            {!session ? (
              <p className="muted" style={{ margin: "0 0 16px" }}>
                <Link href="/app" style={{ textDecoration: "underline" }}>
                  Sign in with Google
                </Link>{" "}
                to see your balance, copy your shareable pay link, and send GNOT without a wallet.
              </p>
            ) : (
              <>
                <dl className="kv" style={{ margin: "0 0 18px" }}>
                  <dt>Balance</dt>
                  <dd className="ok">
                    {balance === null ? (
                      <span className="muted">{readFailed ? "Unavailable: could not read the chain" : "Reading…"}</span>
                    ) : (
                      <>
                        {fmtGnot(balance)} <span className="muted mono">({balance.toLocaleString()} ugnot)</span>
                      </>
                    )}
                  </dd>
                  <dt>Session spent</dt>
                  <dd>{sessionSpent === null ? "—" : fmtGnot(sessionSpent)} / 2 GNOT limit</dd>
                  <dt>Your Identity</dt>
                  <dd className="mono" style={{ overflowWrap: "anywhere" }}>
                    {session.identity}
                  </dd>
                </dl>
                <button className="btn" type="button" onClick={() => void copyShareLink()}>
                  {copied ? "Copied pay link ✓" : "Copy shareable pay link"}
                </button>
              </>
            )}

            <div style={{ marginTop: 24, borderTop: "1px solid var(--line)", paddingTop: 18 }}>
              <h3 className="hd" style={{ fontSize: 18, margin: "0 0 8px" }}>
                Fund via share link (Deposit with Adena)
              </h3>
              <label htmlFor="acc-dep-id" className="muted" style={{ fontSize: 13 }}>
                Recipient Google identity (64-char hex)
              </label>
              <input
                id="acc-dep-id"
                value={depositTo}
                onChange={(e) => setDepositTo(e.target.value)}
                placeholder="c10d7e2095..."
                className="mono"
                style={{
                  width: "100%",
                  margin: "6px 0 10px",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--line2)",
                  background: "var(--well)",
                  color: "var(--ink)",
                  fontSize: 12,
                }}
              />
              {session && /^[0-9a-f]{64}$/.test(depositTo.trim().toLowerCase()) && depositTo.trim().toLowerCase() !== session.identity && (
                <p className="notice" style={{ margin: "0 0 10px", fontSize: 13 }}>
                  This pays <strong>another</strong> Google account, not yours. Only its owner can spend the deposit.
                </p>
              )}
              <label htmlFor="acc-dep-amt" className="muted" style={{ fontSize: 13 }}>
                Amount (GNOT, 0.05 – 5)
              </label>
              <input
                id="acc-dep-amt"
                value={depositAmt}
                onChange={(e) => setDepositAmt(e.target.value)}
                style={{
                  width: "100%",
                  margin: "6px 0 14px",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--line2)",
                  background: "var(--well)",
                  color: "var(--ink)",
                }}
              />
              <button className="btn primary" disabled={busy} onClick={() => void depositWithAdena()}>
                {busy ? "Working…" : "Deposit GNOT with Adena"}
              </button>
            </div>
          </section>
        </BorderBeam>

        <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={6} delay={-3} length={12}>
          <section className="card" aria-labelledby="acc-send" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <h2 id="acc-send" className="hd" style={{ fontSize: 22, margin: 0 }}>
              Send or Withdraw
            </h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`btn ${mode === "send" ? "primary" : ""}`}
                style={{ padding: "8px 14px", fontSize: 13 }}
                onClick={() => setMode("send")}
              >
                Send to g1 address
              </button>
              <button
                type="button"
                className={`btn ${mode === "transfer" ? "primary" : ""}`}
                style={{ padding: "8px 14px", fontSize: 13 }}
                onClick={() => setMode("transfer")}
              >
                Pay Google ID
              </button>
              <button
                type="button"
                className={`btn ${mode === "withdraw" ? "primary" : ""}`}
                style={{ padding: "8px 14px", fontSize: 13 }}
                onClick={() => setMode("withdraw")}
              >
                Withdraw (Linked Wallet)
              </button>
            </div>
            <div>
              <label htmlFor="acc-rec" className="muted" style={{ fontSize: 13 }}>
                {mode === "transfer" ? "Recipient Google identity (64-hex)" : "Recipient g1... address"}
              </label>
              <input
                id="acc-rec"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder={mode === "transfer" ? "b44a6951..." : "g1..."}
                className="mono"
                style={{
                  width: "100%",
                  margin: "6px 0 12px",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--line2)",
                  background: "var(--well)",
                  color: "var(--ink)",
                  fontSize: 12,
                }}
              />
              <label htmlFor="acc-amt" className="muted" style={{ fontSize: 13 }}>
                Amount (GNOT, min 0.001)
              </label>
              <input
                id="acc-amt"
                value={sendAmt}
                onChange={(e) => setSendAmt(e.target.value)}
                style={{
                  width: "100%",
                  margin: "6px 0 14px",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--line2)",
                  background: "var(--well)",
                  color: "var(--ink)",
                }}
              />
              <button className="btn primary" disabled={busy || (mode !== "withdraw" && !session)} onClick={() => void submitOut()}>
                {busy ? "Sending…" : mode === "withdraw" ? "Withdraw with linked wallet" : "Send without wallet"}
              </button>
            </div>

            {note && (
              <p
                className={`notice ${note.kind === "err" ? "err" : ""}`}
                role={note.kind === "err" ? "alert" : "status"}
                style={{ margin: 0 }}
              >
                {note.text}
              </p>
            )}

            {stats && (
              <dl className="cp-stats">
                <div>
                  <dt>GNOT held</dt>
                  <dd>{fmtGnot(stats.totalEscrowed).replace(" GNOT", "")}</dd>
                </div>
                <div>
                  <dt>Accounts</dt>
                  <dd>{stats.accounts}</dd>
                </div>
                <div>
                  <dt>Deposits</dt>
                  <dd>{stats.deposits}</dd>
                </div>
                <div>
                  <dt>Sends</dt>
                  <dd>{stats.sends + stats.transfers}</dd>
                </div>
              </dl>
            )}
          </section>
        </BorderBeam>
      </div>
      {trace && (
        <details className="card signed-panel">
          <summary>See exactly what you signed</summary>
          <SignedBytes callerRealm={REALMS.account} action={trace.action} seq={trace.seq} sig={trace.sig} />
        </details>
      )}
      <RelayerStrip />
    </div>
  );
}

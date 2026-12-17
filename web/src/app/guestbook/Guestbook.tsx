"use client";

import { ADENA_MISSING } from "@/lib/adena";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { promptAlertFromError } from "@/lib/alert";
import { REALMS, realmUrl } from "@/lib/config";
import { signInHref } from "@/lib/returnto";
import { cleanMessage, signAction as guestAction } from "@/lib/guestbook";
import { type Active, loadActive, SESSION_EVENT, saveLast, signAction } from "@/lib/session";
import RelayerStrip from "@/components/RelayerStrip";
import SignedBytes from "@/components/SignedBytes";
import { BorderBeam } from "@/components/ui/border-beam";
import CodeWindow from "@/components/CodeWindow";
import Button from "@/components/ui/button";

type Entry = { id: string; message: string };
type Note = { kind: "ok" | "err"; text: string };
type Adena = {
  AddEstablish(name: string): Promise<unknown>;
  GetAccount(): Promise<{ data?: { address?: string } }>;
  DoContract(tx: unknown): Promise<{ status?: string; message?: string }>;
};

const CODE = `import totient "gno.land/r/nym-totient000/totient/v2"

func Sign(cur realm, message, sessionPubHex string, seq int64, sigHex string) string {
	message = mustText(message)
	id := totient.Authorize(cross(cur), sessionPubHex, "guestbook:"+message, seq, sigHex)
	entries.Set(id, message) // one entry per Google account
	return id
}

func SignWithWallet(cur realm, message string) string {
	id, ok := totient.IdentityOf(cur.Previous().Address()) // a linked wallet
	if !ok {
		panic("guestbook: this wallet is not linked to a Google identity")
	}
	entries.Set(id, mustText(message))
	return id
}`;

export default function Guestbook() {
  const [entries, setEntries] = useState<{ count: number; entries: Entry[] } | null>(null);
  const [session, setSession] = useState<Active | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [trace, setTrace] = useState<{ action: string; seq: number; sig: string } | null>(null);

  const refresh = useCallback(async () => {
    const b = await fetch("/api/guestbook")
      .then((r) => r.json())
      .catch(() => null);
    if (b?.ok) setEntries({ count: b.count, entries: b.entries });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setSession(loadActive());
      await refresh();
    };
    void init();
    const sync = () => setSession(loadActive());
    window.addEventListener(SESSION_EVENT, sync);
    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_EVENT, sync);
    };
  }, [refresh]);

  const sign = async () => {
    const s = loadActive();
    const message = cleanMessage(text);
    if (!s) return setSession(null);
    if (!message) {
      const msg = "Write 1 to 140 bytes, on one line.";
      promptAlertFromError(msg, "Invalid message");
      return setNote({ kind: "err", text: msg });
    }
    setBusy(true);
    setNote(null);
    try {
      const q = await fetch(`/api/session?pub=${s.pub}`).then((r) => r.json());
      if (!q?.ok || !q.session) throw new Error("Your session is not on chain any more. Sign in again.");
      const seq: number = q.session.nextSeq;
      const action = guestAction(message);
      const sig = await signAction(s, REALMS.guestbook, action, seq);
      setTrace({ action, seq, sig });
      const r = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, sessionPub: s.pub, seq, sig }),
      }).then((x) => x.json());
      if (!r?.ok) throw new Error(r?.error ?? "Signing failed.");
      saveLast({ realm: REALMS.guestbook, fn: "Sign", args: [message], action, seq, sig });
      setNote({ kind: "ok", text: `Signed in block ${r.height.toLocaleString()} for ${r.gasUsed.toLocaleString()} gas, with no wallet.` });
      setText("");
      await refresh();
      return true;
    } catch (e) {
      const msg = (e as Error).message;
      setNote({ kind: "err", text: msg });
      promptAlertFromError(msg, "Guestbook sign reverted");
    } finally {
      setBusy(false);
    }
  };

  const signWithWallet = async () => {
    const adena = (window as unknown as { adena?: Adena }).adena;
    const message = cleanMessage(text);
    if (!adena) {
      const msg = ADENA_MISSING;
      promptAlertFromError(msg, "Adena wallet not found");
      return setNote({ kind: "err", text: msg });
    }
    if (!message) {
      const msg = "Write 1 to 140 bytes, on one line.";
      promptAlertFromError(msg, "Invalid message");
      return setNote({ kind: "err", text: msg });
    }
    setBusy(true);
    setNote(null);
    setTrace(null);
    try {
      await adena.AddEstablish("Totient");
      const addr = (await adena.GetAccount())?.data?.address;
      if (!addr) throw new Error("Adena did not return an address.");
      const res = await adena.DoContract({
        messages: [
          { type: "/vm.m_call", value: { caller: addr, send: "", pkg_path: REALMS.guestbook, func: "SignWithWallet", args: [message] } },
        ],
        gasFee: 30000,
        gasWanted: 20000000,
      });
      if (res?.status !== "success") throw new Error(res?.message ?? "The wallet did not send the transaction.");
      setNote({ kind: "ok", text: "Signed from your linked wallet: the realm looked up its Google identity with IdentityOf." });
      setText("");
      await refresh();
      return true;
    } catch (e) {
      const msg = (e as Error).message;
      setNote({ kind: "err", text: msg });
      promptAlertFromError(msg, "Wallet signature reverted");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid2">
        <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={6} length={12}>
          <section className="card" aria-labelledby="gb-sign">
            <h2 id="gb-sign" className="hd" style={{ fontSize: 22, margin: "0 0 12px" }}>
              Sign it
            </h2>
            {!session && (
              <p className="notice">
                <Link href={signInHref("/guestbook")} style={{ textDecoration: "underline" }}>
                  Sign in with Google
                </Link>{" "}
                first. Entries are public either way.
              </p>
            )}
            <label htmlFor="gb-msg" className="muted" style={{ fontSize: 14 }}>
              Your message (one per Google account; signing again replaces it)
            </label>
            <input
              id="gb-msg"
              value={text}
              maxLength={140}
              onChange={(e) => setText(e.target.value)}
              placeholder="gm from Google, no wallet"
              style={{
                width: "100%",
                margin: "8px 0 12px",
                padding: "12px 14px",
                borderRadius: 10,
                border: "1px solid var(--line2)",
                background: "var(--well)",
                color: "var(--ink)",
                font: "inherit",
              }}
            />
            <div className="btns">
              <Button disabled={!session || busy} sentLabel="Signed" onClick={() => sign()}>
                {busy ? "Signing…" : "Sign with my Google session"}
              </Button>
              <Button variant="dark" disabled={busy} sentLabel="Signed" onClick={() => signWithWallet()}>
                Sign with my linked wallet
              </Button>
            </div>
            {trace && (
              <div className="trace">
                <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                  What your session key signed. The calling realm is the guestbook, so this signature is useless in the poll or anywhere
                  else:
                </p>
                <SignedBytes callerRealm={REALMS.guestbook} action={trace.action} seq={trace.seq} sig={trace.sig} />
              </div>
            )}
            {note && (
              <p
                className={`notice ${note.kind === "err" ? "err" : ""}`}
                role={note.kind === "err" ? "alert" : "status"}
                style={{ marginTop: 12 }}
              >
                {note.text}
              </p>
            )}
          </section>
        </BorderBeam>

        <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={6} delay={-3} length={12}>
          <section className="card" aria-labelledby="gb-entries" style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
              <h2 id="gb-entries" className="hd" style={{ fontSize: 22, margin: "0 0 12px" }}>
                Entries {entries ? `(${entries.count})` : ""}
              </h2>
              <a
                href={realmUrl(REALMS.guestbook)}
                target="_blank"
                rel="noreferrer"
                className="muted"
                style={{ fontSize: 13, textDecoration: "underline" }}
              >
                view on gnoweb
              </a>
            </div>
            {!entries && <p className="muted">Reading the chain…</p>}
            {entries?.entries.length === 0 && <p className="muted">No entries yet. Be the first.</p>}
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
              {entries?.entries.map((e) => (
                <li key={e.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}>
                  <span className="mono muted" style={{ fontSize: 12 }}>
                    identity {e.id}…
                  </span>
                  <div style={{ overflowWrap: "anywhere" }}>{e.message}</div>
                </li>
              ))}
            </ul>
            <div style={{ marginTop: "auto", paddingTop: 24 }}>
              <h3 className="hd" style={{ fontSize: 16, margin: "0 0 10px" }}>
                What happens when you sign
              </h3>
              <ol className="steps" style={{ counterReset: "none" }}>
                {[
                  "Your browser's session key signs \u201cguestbook:<message>\u201d with its next sequence number.",
                  "The relayer pays the gas and calls guestbook.Sign. It cannot change what you signed.",
                  "The guestbook asks the login realm, through Authorize, which Google account signed it.",
                  "The login realm checks the signature, the realm, the chain and the sequence, then returns your identity.",
                  "The guestbook stores one entry for that identity. No token, email or name ever reaches it.",
                ].map((t, i) => (
                  <li key={i} className="done">
                    <span className="dot" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span>{t}</span>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </BorderBeam>
      </div>
      <BorderBeam className="fade grid min-w-0 rounded-2xl" speed={7} delay={-1.5} length={12} style={{ marginTop: 24 }}>
        <section className="card min-w-0" aria-labelledby="gb-code">
          <h2 id="gb-code" className="hd" style={{ fontSize: 22, margin: "0 0 12px" }}>
            The realm&apos;s whole integration
          </h2>
          <CodeWindow code={CODE} file="guestbook.gno" path={REALMS.guestbook} />
          <p className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>
            Full source and tests on{" "}
            <a
              href="https://github.com/lazyKid64/Totient/tree/main/gno/r/nym-totient000/totient/guestbook"
              style={{ textDecoration: "underline" }}
            >
              GitHub
            </a>
            ; the guide is{" "}
            <a href="https://github.com/lazyKid64/Totient/blob/main/docs/INTEGRATE.md" style={{ textDecoration: "underline" }}>
              INTEGRATE.md
            </a>
            .
          </p>
        </section>
      </BorderBeam>
      <RelayerStrip />
    </>
  );
}

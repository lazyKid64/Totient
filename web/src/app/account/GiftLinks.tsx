"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { ed25519 } from "@noble/curves/ed25519.js";
import { promptAlertFromError } from "@/lib/alert";
import { REALMS } from "@/lib/config";
import { cancelGiftAction, giftAction, toHex } from "@/lib/encoding";
import { fmtGnot, parseGnotToUgnot } from "@/lib/gnot";
import { type Active, loadActive, SESSION_EVENT, signAction } from "@/lib/session";
import Button from "@/components/ui/button";

/** Fired after a gift moves coins, so the account card reloads its balance. */
export const ACCOUNT_EVENT = "totient:account";

type Adena = {
  AddEstablish(name: string): Promise<unknown>;
  GetAccount(): Promise<{ data?: { address?: string } }>;
  DoContract(tx: unknown): Promise<{ status?: string; message?: string }>;
};

type OpenClaim = { link: string; status: string; amount?: number; expires?: number };

const TTLS = [
  { label: "1 day", s: 86_400 },
  { label: "7 days", s: 7 * 86_400 },
  { label: "30 days", s: 30 * 86_400 },
];

const input = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid var(--line2)",
  background: "var(--well)",
  color: "var(--ink)",
} as const;

/** Asks Adena for the connected wallet. */
async function connectAdena(): Promise<{ adena: Adena; addr: string }> {
  const adena = (window as unknown as { adena?: Adena }).adena;
  if (!adena) throw new Error("Adena wallet not found in this browser.");
  await adena.AddEstablish("Totient");
  const addr = (await adena.GetAccount())?.data?.address;
  if (!addr) throw new Error("Adena did not return an address.");
  return { adena, addr };
}

async function openGiftsOf(by: string): Promise<OpenClaim[] | null> {
  const r = await fetch(`/api/claim?by=${by}`)
    .then((x) => x.json())
    .catch(() => null);
  return r?.ok ? (r.claims as OpenClaim[]) : null;
}

/** True once the chain shows an open gift for this link key. Used when the
 *  reply to a payment was lost, so a paid link is never thrown away. */
async function giftIsOpen(pub: string): Promise<boolean> {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`/api/claim?link=${pub}`)
      .then((x) => x.json())
      .catch(() => null);
    if (r?.ok && r.claim?.status === "open") return true;
    await new Promise((res) => setTimeout(res, 2000));
  }
  return false;
}

async function sessionSeq(s: Active): Promise<number> {
  const q = await fetch(`/api/session?pub=${s.pub}`).then((r) => r.json());
  if (!q?.ok || !q.session) throw new Error("Your session is not on chain any more. Sign in again.");
  return q.session.nextSeq;
}

/** Gift GNOT to anyone by link: they claim it by signing in with Google. */
export default function GiftLinks() {
  const [session, setSession] = useState<Active | null>(null);
  const [amt, setAmt] = useState("0.1");
  const [ttl, setTtl] = useState(TTLS[1].s);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ pub: string; url: string; qr: string; amount: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenClaim[] | null>(null);
  // Gifts paid by the Adena wallet: null until the person connects it.
  const [walletOpen, setWalletOpen] = useState<OpenClaim[] | null>(null);
  // Older account realms have no claim links: hide the section there.
  const [supported, setSupported] = useState(false);

  const loadOpen = useCallback(async (s: Active | null) => {
    setOpen(s ? await openGiftsOf(s.identity) : null);
  }, []);

  useEffect(() => {
    void fetch("/api/account")
      .then((x) => x.json())
      .then((r) => setSupported(typeof r?.stats?.openClaims === "number"))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const sync = () => {
      const a = loadActive();
      setSession(a);
      void loadOpen(a);
    };
    const t = setTimeout(sync, 0);
    window.addEventListener(SESSION_EVENT, sync);
    return () => {
      clearTimeout(t);
      window.removeEventListener(SESSION_EVENT, sync);
    };
  }, [loadOpen]);

  const fail = (msg: string, title = "Gift link not made") => {
    setErr(msg);
    promptAlertFromError(msg, title);
  };

  const make = async (fund: "account" | "adena") => {
    setErr(null);
    setMade(null);
    const ugnot = parseGnotToUgnot(amt);
    if (!ugnot || ugnot < 50_000 || ugnot > 5_000_000) return fail("A gift must be between 0.05 GNOT and 5 GNOT.");
    // The link key: its secret half only ever lives in the link's #fragment.
    const sk = ed25519.utils.randomSecretKey();
    const pub = toHex(ed25519.getPublicKey(sk));
    setBusy(true);
    let asked = false;
    const show = async () => {
      const url = `${window.location.origin}/claim#k=${toHex(sk)}`;
      const qr = await QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#0b0b0c", light: "#ffffff" } });
      setMade({ pub, url, qr, amount: ugnot });
      window.dispatchEvent(new Event(ACCOUNT_EVENT));
      void loadOpen(loadActive());
    };
    try {
      if (fund === "account") {
        const s = loadActive();
        if (!s) throw new Error("Sign in with Google to gift from your Totient Account.");
        const seq = await sessionSeq(s);
        const sig = await signAction(s, REALMS.account, giftAction(pub, ugnot, ttl), seq);
        asked = true;
        const r = await fetch("/api/claim", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode: "gift", link: pub, amount: ugnot, ttl, sessionPub: s.pub, seq, sig }),
        }).then((x) => x.json());
        if (!r?.ok) throw new Error(r?.error ?? "The relayer did not make the gift.");
      } else {
        const { adena, addr } = await connectAdena();
        asked = true;
        const res = await adena.DoContract({
          messages: [
            {
              type: "/vm.m_call",
              value: { caller: addr, send: `${ugnot}ugnot`, pkg_path: REALMS.account, func: "CreateClaim", args: [pub, String(ttl)] },
            },
          ],
          gasFee: 50000,
          gasWanted: 25000000,
        });
        if (res?.status !== "success") throw new Error(res?.message ?? "The wallet did not send the transaction.");
        void openGiftsOf(addr).then(setWalletOpen);
      }
      await show();
      return true;
    } catch (e) {
      // The payment may have landed even though its reply did not.
      if (asked && (await giftIsOpen(pub))) {
        await show();
        return true;
      }
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const findWalletGifts = async () => {
    setBusy(true);
    setErr(null);
    try {
      const list = await openGiftsOf((await connectAdena()).addr);
      if (!list) throw new Error("Could not read your gifts from the chain. Try again in a minute.");
      setWalletOpen(list);
    } catch (e) {
      fail((e as Error).message, "Adena gifts not loaded");
    } finally {
      setBusy(false);
    }
  };

  const cancelWithAdena = async (link: string) => {
    setBusy(true);
    setErr(null);
    try {
      const { adena, addr } = await connectAdena();
      const res = await adena.DoContract({
        messages: [{ type: "/vm.m_call", value: { caller: addr, send: "", pkg_path: REALMS.account, func: "CancelClaim", args: [link] } }],
        gasFee: 50000,
        gasWanted: 25000000,
      });
      if (res?.status !== "success") throw new Error(res?.message ?? "The wallet did not send the transaction.");
      setMade((m) => (m?.pub === link ? null : m));
      window.dispatchEvent(new Event(ACCOUNT_EVENT));
      setWalletOpen(await openGiftsOf(addr));
    } catch (e) {
      fail((e as Error).message, "Gift not cancelled");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (link: string) => {
    const s = loadActive();
    if (!s) return;
    setBusy(true);
    setErr(null);
    try {
      const seq = await sessionSeq(s);
      const sig = await signAction(s, REALMS.account, cancelGiftAction(link), seq);
      const r = await fetch("/api/claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "ungift", link, sessionPub: s.pub, seq, sig }),
      }).then((x) => x.json());
      if (!r?.ok) throw new Error(r?.error ?? "The relayer did not cancel the gift.");
      setMade((m) => (m?.pub === link ? null : m));
      window.dispatchEvent(new Event(ACCOUNT_EVENT));
      await loadOpen(s);
    } catch (e) {
      fail((e as Error).message, "Gift not cancelled");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!made) return;
    await navigator.clipboard.writeText(made.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!supported) return null;

  const list = (title: string, gifts: OpenClaim[], takeBack: (link: string) => Promise<void>) => (
    <div style={{ display: "grid", gap: 8 }}>
      <h3 className="hd" style={{ fontSize: 16, margin: 0 }}>
        {title}
      </h3>
      {gifts.map((c) => (
        <div key={c.link} style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <span className="mono" style={{ fontSize: 13 }}>
            {c.amount !== undefined ? fmtGnot(c.amount) : "?"} ·{" "}
            {c.status === "expired" ? "expired" : `until ${new Date((c.expires ?? 0) * 1000).toLocaleDateString()}`} · {c.link.slice(0, 10)}
            …
          </span>
          <Button variant="dark" disabled={busy} onClick={() => void takeBack(c.link)}>
            Take back
          </Button>
        </div>
      ))}
    </div>
  );

  return (
    <section className="card" aria-labelledby="gift-h" style={{ display: "grid", gap: 16 }}>
      <div>
        <h2 id="gift-h" className="hd" style={{ fontSize: 22, margin: "0 0 6px" }}>
          Gift GNOT by link
        </h2>
        <p className="muted" style={{ margin: 0 }}>
          Send GNOT to anyone, even someone with no wallet. They open the link, sign in with Google, and it lands in their Totient Account.
          Treat the link like cash: whoever opens it first and signs in gets it. You can take back an unclaimed gift.
        </p>
      </div>

      <div className="grid2" style={{ alignItems: "end" }}>
        <label style={{ display: "grid", gap: 6 }}>
          <span className="muted" style={{ fontSize: 13 }}>
            Amount (GNOT, 0.05 – 5)
          </span>
          <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" style={input} />
        </label>
        <label style={{ display: "grid", gap: 6 }}>
          <span className="muted" style={{ fontSize: 13 }}>
            Link works for
          </span>
          <select value={ttl} onChange={(e) => setTtl(Number(e.target.value))} style={input}>
            {TTLS.map((t) => (
              <option key={t.s} value={t.s}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <Button disabled={busy || !session} sentLabel="Link ready" onClick={() => make("account")}>
          {busy ? "Working…" : "Make a gift link"}
        </Button>
        <Button variant="dark" disabled={busy} sentLabel="Link ready" onClick={() => make("adena")}>
          Make link with Adena
        </Button>
      </div>

      {err && (
        <p className="notice err" role="alert" style={{ margin: 0 }}>
          {err}
        </p>
      )}

      {made && (
        <div className="notice" role="status" style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", margin: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={made.qr} width={140} height={140} alt="QR code for the gift link" style={{ borderRadius: 10 }} />
          <div style={{ display: "grid", gap: 8, minWidth: 0, flex: 1 }}>
            <strong>{fmtGnot(made.amount)} is waiting for whoever opens this link.</strong>
            <span className="mono" style={{ fontSize: 12, wordBreak: "break-all" }}>
              {made.url}
            </span>
            <span className="muted" style={{ fontSize: 13 }}>
              Copy it now: the secret after # is never sent to our server or stored anywhere, so it cannot be shown again.
            </span>
            <div>
              <Button variant="dark" onClick={() => void copy()}>
                {copied ? "Copied" : "Copy gift link"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {session && open && open.length > 0 && list("Your unclaimed gifts", open, cancel)}
      {walletOpen && walletOpen.length > 0 && list("Unclaimed gifts from your Adena wallet", walletOpen, cancelWithAdena)}
      {walletOpen?.length === 0 && (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Your Adena wallet has no unclaimed gifts.
        </p>
      )}
      {!walletOpen && (
        <div>
          <Button variant="dark" disabled={busy} onClick={() => void findWalletGifts()}>
            Find gifts I made with Adena
          </Button>
        </div>
      )}
    </section>
  );
}

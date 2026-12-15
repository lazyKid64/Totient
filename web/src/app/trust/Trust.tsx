"use client";

import { useEffect, useState } from "react";
import { GNOWEB_URL, REALMS } from "@/lib/config";
import { BorderBeam } from "@/components/ui/border-beam";

type Registry = {
  admin: string;
  threshold: number;
  delay: number;
  lifetime: number;
  now: number;
  attesters: string[];
  keys: { kid: string; status: string; approvals: number; proposedAt: number; activeFrom: number; expires: number }[];
  events: string[];
};

function dur(s: number) {
  if (s <= 0) return "none";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return h ? `${d} d ${h} h` : `${d} d`;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${Math.max(m, 1)} min`;
}

function label(k: Registry["keys"][number], now: number) {
  if (k.status === "active") return { text: `active · expires in ${dur(k.expires - now)}`, cls: "ok" };
  if (k.status.includes("expired")) return { text: "expired", cls: "muted" };
  if (k.status.includes("delay")) return { text: `in public delay · usable in ${dur(k.activeFrom - now)}`, cls: "" };
  return { text: k.status.replace(/^keys: /, "").replace(/ \(rule \d+\)$/, ""), cls: "muted" };
}

export default function Trust() {
  const [r, setR] = useState<Registry | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/keys")
      .then((x) => x.json())
      .then((b) => (b?.ok ? setR(b.registry) : setError(b?.error ?? "Could not read the key registry.")))
      .catch(() => setError("Could not read the key registry."));
  }, []);

  if (error) return <p className="notice err">{error}</p>;
  if (!r) return <p className="muted">Reading the key registry from chain…</p>;
  const active = r.keys.filter((k) => k.status === "active").length;

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        <Stat big={`${r.threshold} of ${r.attesters.length}`} label="attesters must agree on a key" delay={0} />
        <Stat big={dur(r.delay)} label="public delay before a key is usable" delay={-2} />
        <Stat big={String(active)} label="Google keys usable now" delay={-4} />
      </div>

      <BorderBeam className="grid min-w-0 rounded-2xl" speed={7} delay={-1} length={12}>
        <section className="card">
          <h2 className="hd" style={{ fontSize: 20, margin: "0 0 12px" }}>
            Keys
          </h2>
          {r.keys.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No keys registered yet.
            </p>
          ) : (
            <dl className="kv">
              {r.keys.map((k) => {
                const l = label(k, r.now);
                return (
                  <div key={k.kid} style={{ display: "contents" }}>
                    <dt className="mono" title={k.kid}>
                      {k.kid.length > 16 ? `${k.kid.slice(0, 8)}…${k.kid.slice(-6)}` : k.kid}
                    </dt>
                    <dd className={l.cls} style={{ fontFamily: "inherit" }}>
                      {l.text} · {k.approvals} approval{k.approvals === 1 ? "" : "s"}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </section>
      </BorderBeam>

      <div style={{ display: "grid", gap: 24, gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <BorderBeam className="grid min-w-0 rounded-2xl" speed={7} delay={-2.5} length={12}>
          <section className="card">
            <h2 className="hd" style={{ fontSize: 18, margin: "0 0 10px" }}>
              Attesters
            </h2>
            {r.attesters.map((a) => (
              <p key={a} className="mono" style={{ margin: "0 0 6px", fontSize: 13, overflowWrap: "anywhere" }}>
                {a}
              </p>
            ))}
            <p className="muted" style={{ fontSize: 13, margin: "12px 0 0" }}>
              The admin who sets this list is <span className="mono">{r.admin.slice(0, 10)}…</span>. The plan is to hand it to GovDAO.
            </p>
          </section>
        </BorderBeam>
        <BorderBeam className="grid min-w-0 rounded-2xl" speed={7} delay={-4.5} length={12}>
          <section className="card">
            <h2 className="hd" style={{ fontSize: 18, margin: "0 0 10px" }}>
              If the attesters were compromised
            </h2>
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              They could register a fake key and sign in as any Google account in the realms that use Totient: that is the trust this design
              asks for. But a fake key can only appear in public: it waits out the public delay ({dur(r.delay)}) on this page, where any
              attester can veto it, and every key expires after {dur(r.lifetime)}. No email, name or photo is on chain to steal; only
              Google&apos;s account number (sub), inside each login transaction.
            </p>
          </section>
        </BorderBeam>
      </div>

      {r.events.length > 0 && (
        <BorderBeam className="grid min-w-0 rounded-2xl" speed={8} delay={-3} length={10}>
          <section className="card">
            <h2 className="hd" style={{ fontSize: 18, margin: "0 0 10px" }}>
              Registry log
            </h2>
            <ol className="mono" style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--soft)", display: "grid", gap: 4 }}>
              {[...r.events].reverse().map((e, i) => (
                <li key={i} style={{ overflowWrap: "anywhere" }}>
                  {e}
                </li>
              ))}
            </ol>
          </section>
        </BorderBeam>
      )}
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        Source of truth:{" "}
        <a
          href={`${GNOWEB_URL}/${REALMS.keys.replace(/^gno\.land\//, "")}`}
          target="_blank"
          rel="noreferrer"
          style={{ textDecoration: "underline" }}
        >
          the keys realm on gnoweb
        </a>
        .
      </p>
    </div>
  );
}

function Stat({ big, label, delay = 0 }: { big: string; label: string; delay?: number }) {
  return (
    <BorderBeam className="grid min-w-0 rounded-2xl" speed={6} delay={delay} length={14}>
      <div className="card" style={{ padding: 18 }}>
        <p className="mono" style={{ margin: 0, fontSize: 28 }}>
          {big}
        </p>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {label}
        </p>
      </div>
    </BorderBeam>
  );
}

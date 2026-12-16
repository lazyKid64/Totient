"use client";

import { useCallback, useEffect, useState } from "react";
import { promptAlertFromError } from "@/lib/alert";
import { BorderBeam } from "@/components/ui/border-beam";
import Button from "@/components/ui/button";

type Attack = { id: number; name: string; what: string; expect: string; last: string; height: number; runs: number; ok: boolean | null };
type LabView = { chain: string; runs: number; forgeries: number; attacks: Attack[] };

export default function Lab() {
  const [lab, setLab] = useState<LabView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [fresh, setFresh] = useState<Record<number, { result: string; gasUsed: number; height: number } | string>>({});

  const refresh = useCallback(async () => {
    const b = await fetch("/api/lab")
      .then((r) => r.json())
      .catch(() => null);
    if (b?.ok) {
      setLab(b.lab);
      setError(null);
    } else setError(b?.error ?? "Could not load the Attack Lab.");
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      await Promise.resolve();
      if (!cancelled) await refresh();
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const run = async (id: number) => {
    setBusy(id);
    const b = await fetch("/api/lab", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) })
      .then((r) => r.json())
      .catch(() => null);
    if (!b?.ok) {
      promptAlertFromError(b?.error ?? "Could not reach the Attack Lab relayer.", "Attack Lab request failed");
    }
    setFresh((f) => ({ ...f, [id]: b?.ok ? { result: b.result, gasUsed: b.gasUsed, height: b.height } : (b?.error ?? "request failed") }));
    setBusy(null);
    await refresh();
  };

  if (error) return <p className="notice err">{error}</p>;
  if (!lab) return <p className="muted">Loading the lab from chain…</p>;

  const attacks = lab.attacks.filter((a) => a.id !== 0);
  const refused = attacks.filter((a) => a.ok === true).length;
  const control = lab.attacks[0];

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        <Stat
          big={`${refused} / ${attacks.length}`}
          label="attacks refused on chain for the expected reason"
          good={refused === attacks.length}
          delay={0}
        />
        <Stat big={String(lab.forgeries)} label="forgeries accepted, ever" good={lab.forgeries === 0} delay={-2} />
        <Stat big={String(lab.runs)} label={`runs recorded on ${lab.chain}`} delay={-4} />
      </div>
      <BorderBeam className="grid min-w-0 rounded-2xl" speed={8} delay={-1.5} length={10}>
        <div className="card min-w-0" style={{ padding: 0, overflowX: "auto" }}>
          <table className="lab-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--muted)", fontSize: 12 }}>
                <th style={th}>#</th>
                <th style={th}>Attack</th>
                <th style={th}>Chain&apos;s answer</th>
                <th style={{ ...th, textAlign: "right" }}>Run</th>
              </tr>
            </thead>
            <tbody>
              {[control, ...attacks].map((a) => {
                const f = fresh[a.id];
                const answer = typeof f === "object" ? f.result : a.runs > 0 ? a.last : "not run yet";
                const good = a.id === 0 ? answer === "accepted" : answer.startsWith("rejected:");
                return (
                  <tr key={a.id} style={{ borderTop: "1px solid var(--line)" }}>
                    <td data-col="num" style={{ ...td, color: "var(--muted)" }} className="mono">
                      {a.id}
                    </td>
                    <td data-col="attack" style={td}>
                      <div style={{ fontWeight: 600 }}>{a.name}</div>
                      <div className="muted" style={{ fontSize: 13 }}>
                        {a.what}
                      </div>
                    </td>
                    <td data-col="result" style={td}>
                      <div className={`mono ${answer === "not run yet" ? "muted" : good ? "ok" : "bad"}`} style={{ fontSize: 12.5 }}>
                        {answer}
                      </div>
                      {typeof f === "object" && (
                        <div className="muted" style={{ fontSize: 12 }}>
                          block {f.height.toLocaleString()} · {f.gasUsed.toLocaleString()} gas
                        </div>
                      )}
                      {typeof f === "string" && (
                        <div className="bad" style={{ fontSize: 12 }}>
                          {f}
                        </div>
                      )}
                      {typeof f !== "object" && a.runs > 0 && (
                        <div className="muted" style={{ fontSize: 12 }}>
                          last run in block {a.height.toLocaleString()} · {a.runs} run{a.runs === 1 ? "" : "s"}
                        </div>
                      )}
                    </td>
                    <td data-col="action" style={{ ...td, textAlign: "right" }}>
                      <Button variant="dark" size="sm" disabled={busy !== null} onClick={() => void run(a.id)}>
                        {busy === a.id ? "…" : "Run"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </BorderBeam>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        Row 0 is an honest token, a control: it must pass, or the lab would prove nothing. Attacks are evaluated at the moment they were
        crafted, so the expiry rules test each token&apos;s own timestamps.
      </p>
    </div>
  );
}

const th: React.CSSProperties = { padding: "14px 18px", fontWeight: 600 };
const td: React.CSSProperties = { padding: "14px 18px", verticalAlign: "top" };

function Stat({ big, label, good, delay = 0 }: { big: string; label: string; good?: boolean; delay?: number }) {
  return (
    <BorderBeam className="grid min-w-0 rounded-2xl" speed={6} delay={delay} length={14}>
      <div className="card" style={{ padding: 18 }}>
        <p className={`${good ? "ok" : ""}`} style={{ margin: 0, fontSize: 28 }}>
          {big}
        </p>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {label}
        </p>
      </div>
    </BorderBeam>
  );
}

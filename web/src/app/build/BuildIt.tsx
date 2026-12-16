"use client";

import { useMemo, useState } from "react";
import { BorderBeam } from "@/components/ui/border-beam";
import { CHAIN_ID, REALMS } from "@/lib/config";
import { actionMessage, toHex } from "@/lib/encoding";
import { PRESETS, realmFile } from "./presets";
import Button from "@/components/ui/button";

export default function BuildIt() {
  const [preset, setPreset] = useState(PRESETS[0]);
  const [realm, setRealm] = useState("gno.land/r/you/myapp");
  const [prefix, setPrefix] = useState("myapp:");
  const [copied, setCopied] = useState(false);

  const realmOk = /^gno\.land\/r\/[a-z0-9_]+(\/[a-z0-9_]+)+$/.test(realm);
  const prefixOk = /^[a-z0-9_-]{1,24}:$/.test(prefix) && prefix !== "totient:";
  const code = realmFile(preset, REALMS.login, prefixOk ? prefix : "myapp:", realmOk ? realm : "gno.land/r/you/myapp");
  const action = preset.action(prefixOk ? prefix : "myapp:");
  const bytes = useMemo(
    () => (action && realmOk ? toHex(actionMessage(CHAIN_ID, REALMS.login, realm, action, 0)) : ""),
    [action, realm, realmOk],
  );

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <BorderBeam className="grid min-w-0 rounded-2xl" speed={8} delay={-1} length={11}>
        <section className="card" style={{ display: "grid", gap: 16 }}>
          <h2 className="hd">What are you building?</h2>
          <div role="radiogroup" aria-label="What are you building?" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={p.id === preset.id}
                className="seg"
                onClick={() => {
                  setPreset(p);
                  setCopied(false);
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
          <p className="muted" style={{ margin: 0 }}>
            {preset.what}
          </p>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
            <label style={{ display: "grid", gap: 6 }}>
              <span className="muted">Your realm path</span>
              <input
                className="mono"
                value={realm}
                onChange={(e) => setRealm(e.target.value.trim())}
                spellCheck={false}
                style={{ padding: "10px 12px" }}
              />
              {!realmOk && <span className="bad">Use gno.land/r/&lt;namespace&gt;/&lt;name&gt;</span>}
            </label>
            {preset.action("x:") !== "" && (
              <label style={{ display: "grid", gap: 6 }}>
                <span className="muted">Action prefix (names your realm)</span>
                <input
                  className="mono"
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value.trim())}
                  spellCheck={false}
                  style={{ padding: "10px 12px" }}
                />
                {!prefixOk && (
                  <span className="bad">Lowercase letters, digits, - or _, ending in &quot;:&quot;. &quot;totient:&quot; is reserved.</span>
                )}
              </label>
            )}
          </div>
        </section>
      </BorderBeam>

      <BorderBeam className="grid min-w-0 rounded-2xl" speed={7} delay={-2} length={12}>
        <section className="card" style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <h2 className="hd" style={{ fontSize: 20, margin: 0 }}>
              Your realm
            </h2>
            <Button variant="dark" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))}>
              {copied ? "Copied" : "Copy code"}
            </Button>
          </div>
          <pre className="code" style={{ margin: 0 }}>
            {code}
          </pre>
        </section>
      </BorderBeam>

      {bytes && (
        <BorderBeam className="grid min-w-0 rounded-2xl" speed={7} delay={-4} length={12}>
          <section className="card" style={{ display: "grid", gap: 10 }}>
            <h2 className="hd" style={{ fontSize: 20, margin: 0 }}>
              What the session key signs
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              For the action <span className="mono">{action}</span> at sequence 0 on {CHAIN_ID}. Each field is a 2-byte length and its
              bytes. Your realm path is inside, so a signature made for your realm can&apos;t be spent anywhere else.
            </p>
            <pre className="code" style={{ margin: 0, wordBreak: "break-all", whiteSpace: "pre-wrap" }}>
              {bytes}
            </pre>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Check it against the chain:{" "}
              <span className="mono">
                ActionMessage(&quot;{CHAIN_ID}&quot;, &quot;{REALMS.login}&quot;, &quot;{realm}&quot;, &quot;{action}&quot;, 0)
              </span>{" "}
              in the login realm returns the same bytes.
            </p>
          </section>
        </BorderBeam>
      )}
    </div>
  );
}

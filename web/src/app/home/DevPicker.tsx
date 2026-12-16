"use client";

import { useState } from "react";
import { REALMS } from "@/lib/config";
import { PRESETS, realmFile } from "../build/presets";
import Button from "@/components/ui/button";

/** Working realm code for each /build preset, with the Totient calls lit. */
export default function DevPicker() {
  const [id, setId] = useState(PRESETS[1].id);
  const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[0];
  const code = realmFile(preset, REALMS.login, "myapp:", "gno.land/r/you/myapp");
  return (
    <div className="dev">
      <div>
        <div role="tablist" aria-label="What are you building?" aria-orientation="vertical">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              id={`dev-${p.id}`}
              type="button"
              role="tab"
              aria-selected={p.id === id}
              aria-controls="dev-code"
              className="dev__pick"
              onClick={() => setId(p.id)}
            >
              <b>{p.name}</b>
              <span>{p.what}</span>
            </button>
          ))}
        </div>
        <Button variant="dark" href="/build" style={{ marginTop: 28 }}>
          Open the realm builder
        </Button>
      </div>
      <pre id="dev-code" role="tabpanel" aria-labelledby={`dev-${id}`} tabIndex={0}>
        {code.split(/(totient\.\w+)/).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}
      </pre>
    </div>
  );
}

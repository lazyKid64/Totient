"use client";

import { useState } from "react";
import { REALMS } from "@/lib/config";
import { PRESETS, realmFile } from "../build/presets";
import Button from "@/components/ui/button";
import CodeWindow from "@/components/CodeWindow";

const PATH = "gno.land/r/you/myapp";
const code = (p: (typeof PRESETS)[number]) => realmFile(p, REALMS.login, "myapp:", PATH).trimEnd();
const MOST_LINES = Math.max(...PRESETS.map((p) => code(p).split("\n").length));

/** Working realm code for each /build preset, in an editor window. */
export default function DevPicker() {
  const [id, setId] = useState(PRESETS[1].id);
  const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[0];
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
      <CodeWindow
        code={code(preset)}
        file="myapp.gno"
        path={PATH}
        minLines={MOST_LINES}
        panel={{ id: "dev-code", role: "tabpanel", "aria-label": undefined, "aria-labelledby": `dev-${id}` }}
      />
    </div>
  );
}

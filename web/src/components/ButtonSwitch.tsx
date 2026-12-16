"use client";

import { useEffect, useState } from "react";
import { BUTTON_STYLES } from "./buttonStyles";

const KEY = "totient.previewBtn";

/** Preview only: switches the button design across the whole site. */
export default function ButtonSwitch() {
  const [id, setId] = useState<string>(BUTTON_STYLES[0].id);
  const pick = (v: string) => {
    document.documentElement.dataset.btn = v;
    setId(v);
  };
  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    const t = setTimeout(() => saved && BUTTON_STYLES.some((b) => b.id === saved) && pick(saved), 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="bsw" role="group" aria-label="Preview button design">
      <a href="/buttons">Buttons</a>
      {BUTTON_STYLES.map((b) => (
        <button
          key={b.id}
          type="button"
          title={b.name}
          aria-label={b.name}
          aria-pressed={b.id === id}
          onClick={() => {
            localStorage.setItem(KEY, b.id);
            pick(b.id);
          }}
        >
          {b.name[0]}
        </button>
      ))}
    </div>
  );
}

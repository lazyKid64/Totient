"use client";

import { useEffect, useRef, useState, type HTMLAttributes } from "react";
import { CHAIN_ID } from "@/lib/config";
import { tokenize } from "@/lib/gnotokens";

type Props = {
  code: string;
  /** The file name on the tab. */
  file: string;
  /** The realm path shown above the code. */
  path: string;
  /** Keeps the window this many lines tall, so switching files doesn't move the page. */
  minLines?: number;
  /** Extra attributes for the code area, such as tab panel roles. */
  panel?: HTMLAttributes<HTMLPreElement>;
};

/** A read-only code editor window: tab, path, line numbers and status bar. */
export default function CodeWindow({ code, file, path, minLines, panel }: Props) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const lines = code.replace(/\n+$/, "").split("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      return; // clipboard blocked: the code can still be selected
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="ide">
      <div className="ide__top">
        <span className="ide__dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="ide__tab">{file}</span>
        <button type="button" className="ide__copy" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy code"}
        </button>
      </div>
      <p className="ide__path">{[...path.split("/"), file].join(" › ")}</p>
      <pre tabIndex={0} aria-label={`Code of ${file}`} {...panel} style={{ minHeight: minLines && `calc(${minLines} * 1.65em + 28px)` }}>
        <code>
          {lines.map((line, i) => (
            <span key={i} className="ide__line">
              {tokenize(line).map((t, j) =>
                t.kind ? (
                  <span key={j} className={`tk-${t.kind}`}>
                    {t.text}
                  </span>
                ) : (
                  t.text
                ),
              )}
              {"\n"}
            </span>
          ))}
        </code>
      </pre>
      <div className="ide__bar">
        <span className="ide__net">{CHAIN_ID}</span>
        <span>{lines.length} lines</span>
        <span>UTF-8</span>
        <span>{/\.ya?ml$/.test(file) ? "YAML" : "Gno"}</span>
      </div>
    </div>
  );
}

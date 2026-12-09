// Parses the text that gno.land's vm/qeval returns, one "(value type)" per
// result line, for example:
//   ("a71b..." string)
//   (1796817998 int64)
//   (true bool)
// Only scalar results are supported; that is all the app reads.

export type Scalar = { type: string; value: string | number | boolean };

const LINE = /^\((.*) ([A-Za-z0-9_.\[\]*]+)\)$/;

export function parseEval(out: string): Scalar[] {
  const lines = out
    .trim()
    .split("\n")
    .filter((l) => l.length > 0);
  return lines.map((l) => {
    const m = LINE.exec(l.trim());
    if (!m) throw new Error(`unexpected qeval line: ${l.slice(0, 80)}`);
    const [, raw, type] = m;
    // An address prints as a quoted string with its type, e.g. (".." .uverse.address).
    if (type === "string" || /(^|\.)address$/.test(type)) return { type, value: JSON.parse(raw) as string };
    if (type === "bool") {
      if (raw !== "true" && raw !== "false") throw new Error("bad bool");
      return { type, value: raw === "true" };
    }
    if (/^u?int(8|16|32|64)?$/.test(type)) {
      if (!/^-?\d+$/.test(raw)) throw new Error("bad int");
      const n = Number(raw);
      if (!Number.isSafeInteger(n)) throw new Error("int out of range");
      return { type, value: n };
    }
    throw new Error(`unsupported qeval type ${type}`);
  });
}

/** A Go string literal for a qeval expression, accepting only safe characters. */
export function goString(s: string): string {
  if (!/^[A-Za-z0-9_\-.:]*$/.test(s)) throw new Error("unsafe characters in query argument");
  return `"${s}"`;
}

// A small highlighter for the Gno snippets on this site. It only splits text
// into coloured pieces: joined together, the pieces are always the input.
export type TokenKind = "comment" | "string" | "totient" | "keyword" | "type" | "func" | "number" | "";
export type Token = { kind: TokenKind; text: string };

const KEYWORDS =
  "break|case|const|continue|crossing|default|defer|else|fallthrough|for|func|if|import|interface|map|package|range|return|struct|switch|type|var";
const TYPES = "address|any|bool|byte|error|int|int64|nil|realm|rune|string|true|false|uint|uint64";
const PATTERN = new RegExp(
  [
    "(?<comment>//.*)",
    '(?<string>"(?:\\\\.|[^"\\\\])*"|`[^`]*`)',
    "(?<totient>\\btotient\\.\\w+)",
    `(?<keyword>\\b(?:${KEYWORDS})\\b)`,
    `(?<type>\\b(?:${TYPES})\\b)`,
    "(?<func>\\b[A-Za-z_]\\w*(?=\\())",
    "(?<number>\\b\\d[\\w.]*\\b)",
  ].join("|"),
  "g",
);

/** One line of Gno, as tokens. */
export function tokenize(line: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  for (const m of line.matchAll(PATTERN)) {
    if (m.index > at) out.push({ kind: "", text: line.slice(at, m.index) });
    const kind = Object.entries(m.groups ?? {}).find(([, v]) => v !== undefined)?.[0] as TokenKind;
    out.push({ kind, text: m[0] });
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push({ kind: "", text: line.slice(at) });
  return out;
}

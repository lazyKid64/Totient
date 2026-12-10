// Shared by the guestbook page and API.

/** Mirrors the guestbook realm's mustText, so the relayer never pays for a
 *  message the realm would refuse. */
export function cleanMessage(m: unknown): string | null {
  if (typeof m !== "string") return null;
  for (const ch of m) {
    const c = ch.codePointAt(0)!;
    // C0/C1 controls, bidi overrides, zero-width characters and the BOM are
    // refused: they can disguise a message, and JS trim and Go TrimSpace
    // disagree on U+0085 and U+FEFF.
    if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) return null;
    if ((c >= 0x200b && c <= 0x200f) || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff) return null;
  }
  const s = m.trim();
  if (s.length === 0 || new TextEncoder().encode(s).length > 140) return null;
  return s;
}

/** The action string the session key signs for guestbook.Sign. */
export function signAction(message: string): string {
  return "guestbook:" + message;
}

// Shared by the guestbook page and API.

/** Mirrors the guestbook realm's mustText, so the relayer never pays for a
 *  message the realm would refuse. */
export function cleanMessage(m: unknown): string | null {
  if (typeof m !== "string") return null;
  const s = m.trim();
  if (s.length === 0 || new TextEncoder().encode(s).length > 140) return null;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x20 || c === 0x7f) return null;
  }
  return s;
}

/** The action string the session key signs for guestbook.Sign. */
export function signAction(message: string): string {
  return "guestbook:" + message;
}

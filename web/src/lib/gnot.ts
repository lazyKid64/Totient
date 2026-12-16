/** Exact GNOT text for an ugnot amount: never rounds, so what the user reads is what moves. */
export function fmtGnot(ugnot: number): string {
  const whole = Math.floor(ugnot / 1_000_000);
  const frac = String(ugnot % 1_000_000)
    .padStart(6, "0")
    .replace(/0+$/, "");
  return `${whole}${frac ? `.${frac}` : ""} GNOT`;
}

/** Parses a GNOT amount typed by a user (at most 6 decimals) to ugnot, or null. */
export function parseGnotToUgnot(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,6})?$/.test(trimmed)) return null;
  const [w, f = ""] = trimmed.split(".");
  const ugnot = Number(w) * 1_000_000 + Number(f.padEnd(6, "0"));
  return Number.isSafeInteger(ugnot) ? ugnot : null;
}

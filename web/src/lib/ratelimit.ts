// Fixed-window limits kept in memory, for read-only routes (they cost no
// gas). Routes that spend gas use the durable limits in guard.ts.
type Window = { start: number; count: number };
const windows = new Map<string, Window>();

export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const w = windows.get(key);
  if (!w || now - w.start >= windowMs) {
    windows.set(key, { start: now, count: 1 });
    if (windows.size > 10_000) {
      for (const [k, v] of windows) if (now - v.start >= windowMs) windows.delete(k);
    }
    return true;
  }
  if (w.count >= limit) return false;
  w.count++;
  return true;
}

/** The client's IP. On Vercel, x-real-ip and x-vercel-forwarded-for are set
 *  by the platform and cannot be spoofed; the leftmost X-Forwarded-For entry
 *  is what the client claims, so it is used only as a last resort. */
export function clientIp(h: Headers): string {
  const ip = h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").pop() ?? "local";
  return ip.trim().slice(0, 64);
}

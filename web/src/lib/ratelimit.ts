// Fixed-window limits kept in memory. One process only: enough to stop a
// casual script from draining the relayer during the demo.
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

export function clientIp(h: Headers): string {
  const xf = h.get("x-forwarded-for");
  return (xf ? xf.split(",")[0] : (h.get("x-real-ip") ?? "local")).trim().slice(0, 64);
}

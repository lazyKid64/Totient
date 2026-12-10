import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { clientIp } from "./ratelimit";

// Spend protection for every route that makes the relayer pay gas.
//
// Counters live in Redis (Upstash, over its REST API) when the server has
// KV_REST_API_URL/KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL/_TOKEN, so the
// limits hold across serverless instances and cold starts. If Redis is set up
// but fails, spending routes refuse ("fail closed"). With no Redis configured
// (local development) the counters are kept in memory instead.
//
// A paid request passes, in order: same-origin check, body size cap, a
// per-IP limit, the route's own validation and off-chain precheck, then a
// per-identity (or per-session) limit, a global hourly limit, the relayer's
// minimum balance, and finally a reservation against the daily gas budget.

const URL_ = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "";
const TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? "";
export const DURABLE = Boolean(URL_ && TOKEN);

/** Gas the relayer may spend per UTC day (RELAYER_DAILY_GAS). At onyx-1's
 *  price of 1 ugnot per 1,000 gas, 3 billion gas is 3 GNOT. */
export const DAILY_GAS = Number(process.env.RELAYER_DAILY_GAS ?? 3_000_000_000);
/** Below this balance (ugnot) the relayer stops paying (RELAYER_FLOOR). */
export const FLOOR = Number(process.env.RELAYER_FLOOR ?? 5_000_000);

export class GuardUnavailable extends Error {}

type Cmd = (string | number)[];

async function redis(cmds: Cmd[]): Promise<unknown[]> {
  let res: Response;
  try {
    res = await fetch(`${URL_}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify(cmds.map((c) => c.map(String))),
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
  } catch {
    throw new GuardUnavailable("rate limiter unreachable");
  }
  if (!res.ok) throw new GuardUnavailable(`rate limiter returned ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  for (const r of out) if (r.error) throw new GuardUnavailable(r.error);
  return out.map((r) => r.result);
}

// In-memory fallback: key -> { value, expires (ms) }.
const mem = new Map<string, { v: string; exp: number }>();
function memGet(k: string): string | null {
  const e = mem.get(k);
  if (!e) return null;
  if (e.exp <= Date.now()) {
    mem.delete(k);
    return null;
  }
  return e.v;
}
function memSet(k: string, v: string, ttlSec: number) {
  if (mem.size > 20_000) for (const [key, e] of mem) if (e.exp <= Date.now()) mem.delete(key);
  mem.set(k, { v, exp: Date.now() + ttlSec * 1000 });
}
function memIncr(k: string, by: number, ttlSec: number): number {
  const cur = memGet(k);
  const n = (cur ? Number(cur) : 0) + by;
  if (cur) mem.get(k)!.v = String(n);
  else memSet(k, String(n), ttlSec);
  return n;
}

const P = "totient:";

/** Adds by to a counter that lives ttlSec from its first use. */
async function incr(key: string, by: number, ttlSec: number): Promise<number> {
  if (!DURABLE) return memIncr(P + key, by, ttlSec);
  const [n] = await redis([
    ["INCRBY", P + key, by],
    ["EXPIRE", P + key, ttlSec, "NX"],
  ]);
  return Number(n);
}

/** Counts one hit in a fixed window; false once the limit is passed. */
export async function hit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const slot = Math.floor(Date.now() / 1000 / windowSec);
  return (await incr(`rl:${key}:${slot}`, 1, windowSec)) <= limit;
}

/** Sets key only if absent; false if it was already set (idempotency). */
export async function once(key: string, ttlSec: number): Promise<boolean> {
  if (!DURABLE) {
    if (memGet(P + key) !== null) return false;
    memSet(P + key, "1", ttlSec);
    return true;
  }
  const [r] = await redis([["SET", P + key, "1", "NX", "EX", ttlSec]]);
  return r === "OK";
}

export async function put(key: string, value: string, ttlSec: number): Promise<void> {
  if (!DURABLE) return memSet(P + key, value, ttlSec);
  await redis([["SET", P + key, value, "EX", Math.max(1, Math.floor(ttlSec))]]);
}

export async function get(key: string): Promise<string | null> {
  if (!DURABLE) return memGet(P + key);
  const [v] = await redis([["GET", P + key]]);
  return typeof v === "string" ? v : null;
}

/** Reserves gas against today's budget; false (and nothing reserved) once
 *  the budget would be passed. */
export async function reserveGas(gas: number): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const total = await incr(`gas:${day}`, gas, 2 * 86400);
  if (total <= DAILY_GAS) return true;
  await incr(`gas:${day}`, -gas, 2 * 86400);
  return false;
}

/** Gas reserved so far today. */
export async function gasToday(): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  return Number((await get(`gas:${day}`)) ?? 0);
}

/** Runs f while holding the relayer's lock, so two server instances never
 *  sign with the same account sequence. Waits up to 40 s for the lock. */
export async function withRelayerLock<T>(f: () => Promise<T>): Promise<T> {
  if (!DURABLE) return f();
  const key = P + "relayer:lock";
  const me = randomBytes(12).toString("hex");
  const deadline = Date.now() + 40_000;
  for (;;) {
    const [r] = await redis([["SET", key, me, "NX", "PX", 60_000]]);
    if (r === "OK") break;
    if (Date.now() > deadline) throw new GuardUnavailable("the relayer is busy");
    await new Promise((res) => setTimeout(res, 250));
  }
  try {
    return await f();
  } finally {
    await redis([
      ["EVAL", "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0", 1, key, me],
    ]).catch(() => undefined);
  }
}

export const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");

export function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** Refuses cross-site browser requests: a page on another site cannot make
 *  visitors' browsers spend this relayer's gas. Scripts that send no Origin
 *  are still subject to every limit below. */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

/** The first gate of a paid route: origin, body size and per-IP rate. Returns
 *  the parsed JSON body, or a response to send instead. */
export async function admitRequest(
  req: Request,
  route: string,
  perIpPerMinute: number,
  maxBytes = 8192,
): Promise<{ body: Record<string, unknown> } | { res: NextResponse }> {
  if (!sameOrigin(req)) return { res: fail(403, "cross-site requests are not accepted") };
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) return { res: fail(413, "request too large") };
  let text: string;
  try {
    text = await req.text();
  } catch {
    return { res: fail(400, "could not read the request") };
  }
  if (text.length > maxBytes) return { res: fail(413, "request too large") };
  try {
    if (!(await hit(`${route}:ip:${clientIp(req.headers)}`, perIpPerMinute, 60)))
      return { res: fail(429, "too many requests, try again in a minute") };
  } catch (e) {
    if (e instanceof GuardUnavailable) return { res: fail(503, "the rate limiter is unavailable, so the relayer is paused") };
    throw e;
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { res: fail(400, "body must be JSON") };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { res: fail(400, "body must be a JSON object") };
  return { body: body as Record<string, unknown> };
}

/** The last gate before paying, once the request is known to be valid:
 *  per-subject and global limits, the relayer floor and the gas budget. */
export async function admitSpend(opts: {
  route: string;
  subject: string;
  perSubject: number;
  subjectWindowSec: number;
  globalPerHour: number;
  gas: number;
  balance: () => Promise<number>;
  /** Refuses a second copy of the same request while the first is in flight. */
  onceKey?: string;
}): Promise<NextResponse | null> {
  try {
    if (!(await hit(`${opts.route}:sub:${opts.subject}`, opts.perSubject, opts.subjectWindowSec)))
      return fail(429, "this account has used its share of free transactions for now; try again later");
    if (!(await hit(`${opts.route}:all`, opts.globalPerHour, 3600))) return fail(429, "the relayer is busy, try again in a few minutes");
    if ((await opts.balance()) < FLOOR) return fail(503, "the relayer is low on funds; transactions are paused until it is topped up");
    if (opts.onceKey && !(await once(opts.onceKey, 600))) return fail(409, "this exact request is already being sent");
    if (!(await reserveGas(opts.gas))) return fail(503, "the relayer has spent today's gas budget; try again tomorrow (UTC)");
  } catch (e) {
    if (e instanceof GuardUnavailable) return fail(503, "the rate limiter is unavailable, so the relayer is paused");
    const msg = (e as Error).message ?? "";
    if (msg.includes("RELAYER_MNEMONIC")) return fail(503, "the relayer is not configured on this server");
    return fail(502, "could not read the relayer's balance");
  }
  return null;
}

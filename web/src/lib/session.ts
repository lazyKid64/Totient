// The browser's session key. It lives in sessionStorage (this tab only) and
// never leaves the browser: only its public half goes to Google (inside the
// nonce) and to the chain.
import { ed25519 } from "@noble/curves/ed25519.js";
import { CHAIN_ID, REALMS, SESSION_SECONDS } from "./config";
import { actionMessage, b64url, fromHex, loginNonce, toHex } from "./encoding";

export type Pending = { sk: string; pub: string; exp: number; state: string };
export type Active = {
  sk: string;
  pub: string;
  exp: number;
  identity: string;
  hash: string;
  height: number;
  gasUsed: number;
  /** The ID token used at sign-in. It is already public in the login
   *  transaction; kept in this tab for the inspector and the replay demo. */
  token?: string;
};

/** The last action this tab signed and sent, for the "reuse it" demo. */
export type LastAction = { realm: string; fn: string; args: string[]; action: string; seq: number; sig: string };

const LAST = "totient.last";

export function saveLast(a: LastAction) {
  sessionStorage.setItem(`${LAST}.${a.fn}`, JSON.stringify(a));
}

/** The last action this tab sent through function fn (e.g. "Vote"). */
export function loadLast(fn: string): LastAction | null {
  return read<LastAction>(`${LAST}.${fn}`);
}

const PENDING = "totient.pending";
const ACTIVE = "totient.session";

const now = () => Math.floor(Date.now() / 1000);

function read<T>(k: string): T | null {
  try {
    const v = sessionStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export function newPending(): Pending {
  const sk = ed25519.utils.randomSecretKey();
  const p: Pending = {
    sk: toHex(sk),
    pub: toHex(ed25519.getPublicKey(sk)),
    exp: now() + SESSION_SECONDS,
    state: b64url(crypto.getRandomValues(new Uint8Array(16))),
  };
  sessionStorage.setItem(PENDING, JSON.stringify(p));
  return p;
}

export function takePending(): Pending | null {
  const p = read<Pending>(PENDING);
  sessionStorage.removeItem(PENDING);
  return p;
}

export function nonceFor(p: Pending): string {
  return loginNonce(CHAIN_ID, REALMS.login, fromHex(p.pub), p.exp);
}

export function saveActive(a: Active) {
  sessionStorage.setItem(ACTIVE, JSON.stringify(a));
}

export function loadActive(): Active | null {
  const a = read<Active>(ACTIVE);
  if (a && a.exp > now()) return a;
  sessionStorage.removeItem(ACTIVE);
  return null;
}

export function signOut() {
  sessionStorage.removeItem(ACTIVE);
  for (const fn of ["Vote", "Sign"]) sessionStorage.removeItem(`${LAST}.${fn}`);
  sessionStorage.removeItem(PENDING);
}

/** Signs an action for Authorize, as called from callerRealm ("" = direct). */
export function signAction(a: Active, callerRealm: string, action: string, seq: number): string {
  return toHex(ed25519.sign(actionMessage(CHAIN_ID, REALMS.login, callerRealm, action, seq), fromHex(a.sk)));
}

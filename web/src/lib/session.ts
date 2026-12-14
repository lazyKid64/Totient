// The browser's session key. It is a non-extractable WebCrypto Ed25519 key
// kept in IndexedDB: page script can ask the browser to sign with it, but no
// script can read it out, so even injected code cannot copy it elsewhere.
// Only its public half leaves the browser (inside Google's nonce, and to the
// chain). Browsers without WebCrypto Ed25519 fall back to a key held in this
// tab's sessionStorage.
import { ed25519 } from "@noble/curves/ed25519.js";
import { CHAIN_ID, LINK_SUFFIX, REALMS, SESSION_SECONDS } from "./config";
import { actionMessage, b64url, fromHex, loginNonce, toHex } from "./encoding";

export type Pending = {
  sk?: string;
  pub: string;
  exp: number;
  state: string;
  /** Set when this sign-in is to link the wallet at this address (v2). */
  link?: string;
};
export type Active = {
  /** Only for the sessionStorage fallback; absent for WebCrypto keys. */
  sk?: string;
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

// IndexedDB store of non-extractable keys: pub (hex) -> { key, exp }.
const DB = "totient-keys";
const STORE = "keys";

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function store<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await idb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = f(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

type Stored = { key: CryptoKey; exp: number };

/** Drops keys whose sessions have ended. */
async function pruneKeys() {
  const t = now();
  await store("readwrite", (s) => {
    const c = s.openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) return;
      if ((cur.value as Stored).exp <= t) cur.delete();
      cur.continue();
    };
  });
}

/** A non-extractable Ed25519 key pair, or null if the browser lacks one. */
async function webCryptoKey(): Promise<CryptoKeyPair | null> {
  try {
    const k = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])) as CryptoKeyPair;
    return k.privateKey.extractable ? null : k;
  } catch {
    return null;
  }
}

export async function newPending(link?: string): Promise<Pending> {
  const exp = now() + SESSION_SECONDS;
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  let p: Pending;
  const kp = await webCryptoKey();
  if (kp) {
    const pub = toHex(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)));
    await pruneKeys().catch(() => undefined);
    await store("readwrite", (s) => s.put({ key: kp.privateKey, exp } satisfies Stored, pub));
    p = { pub, exp, state, ...(link ? { link } : {}) };
  } else {
    const sk = ed25519.utils.randomSecretKey();
    p = { sk: toHex(sk), pub: toHex(ed25519.getPublicKey(sk)), exp, state, ...(link ? { link } : {}) };
  }
  sessionStorage.setItem(PENDING, JSON.stringify(p));
  return p;
}

/** How this session's key is held, for display. */
export function keyKind(a: { sk?: string }): string {
  return a.sk ? "in this tab (browser lacks WebCrypto Ed25519)" : "non-extractable WebCrypto key";
}

export function takePending(): Pending | null {
  const p = read<Pending>(PENDING);
  sessionStorage.removeItem(PENDING);
  return p;
}

export function nonceFor(p: Pending): string {
  // A wallet-link sign-in binds the wallet into the nonce's realm field.
  const realm = p.link ? REALMS.login + LINK_SUFFIX + p.link : REALMS.login;
  return loginNonce(CHAIN_ID, realm, fromHex(p.pub), p.exp);
}

export const SESSION_EVENT = "totient:session";

function notifySession() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_EVENT));
}

export function saveActive(a: Active) {
  sessionStorage.setItem(ACTIVE, JSON.stringify(a));
  notifySession();
}

export function loadActive(): Active | null {
  const a = read<Active>(ACTIVE);
  if (a && a.exp > now()) return a;
  sessionStorage.removeItem(ACTIVE);
  return null;
}

export function signOut() {
  const a = read<Active>(ACTIVE);
  if (a && !a.sk) void store("readwrite", (s) => s.delete(a.pub)).catch(() => undefined);
  sessionStorage.removeItem(ACTIVE);
  for (const fn of ["Vote", "Sign"]) sessionStorage.removeItem(`${LAST}.${fn}`);
  sessionStorage.removeItem(PENDING);
  notifySession();
}

/** Signs an action for Authorize, as called from callerRealm ("" = direct). */
export async function signAction(a: Active, callerRealm: string, action: string, seq: number): Promise<string> {
  const msg = actionMessage(CHAIN_ID, REALMS.login, callerRealm, action, seq);
  if (a.sk) return toHex(ed25519.sign(msg, fromHex(a.sk)));
  const stored = await store<Stored>("readonly", (s) => s.get(a.pub) as IDBRequest<Stored>);
  if (!stored) throw new Error("This session's key is gone from this browser. Please sign in again.");
  return toHex(new Uint8Array(await crypto.subtle.sign("Ed25519", stored.key, msg as BufferSource)));
}

/** Ends the session on chain (v2 Logout), then forgets it here. Returns the
 *  transaction hash, or throws why the chain or relayer refused. */
export async function logoutOnChain(a: Active): Promise<string> {
  const q = await fetch(`/api/session?pub=${a.pub}`).then((r) => r.json());
  if (!q?.ok || !q.session) throw new Error("This session is no longer on chain.");
  const seq: number = q.session.nextSeq;
  const sig = await signAction(a, "", "totient:logout", seq);
  const r = await fetch("/api/logout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionPub: a.pub, seq, sig }),
  }).then((x) => x.json());
  if (!r?.ok) throw new Error(r?.error ?? "The relayer did not end the session.");
  return r.hash as string;
}

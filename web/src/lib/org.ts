// Company votes (realm totient/org). Each invite is an ed25519 key made in
// the organiser's browser. Only the Merkle root of the public keys goes on
// chain; the private key travels in the invite link, after the #.
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { b64url, concat, field, fromHex, toHex } from "./encoding";

export const MIN_INVITES = 2;
export const MAX_INVITES = 1024;
export const MAX_OPEN = 3;

export type NewBallot = { org: string; question: string; options: string[]; root: string; invites: number; duration: number };
export type Invite = { ballot: number; index: number; sk: string; proof: string };

const fields = (parts: (string | number)[]) => concat(parts.map((p) => field(String(p))));

export function createAction(b: NewBallot): string {
  return `org:create:${toHex(sha256(fields([b.org, b.question, b.options.join("|"), b.root, b.invites, b.duration])))}`;
}

export function orgVoteAction(ballot: number, option: number, index: number): string {
  return `org:vote:${ballot}:${option}:${index}`;
}

export function inviteMessage(chain: string, realm: string, ballot: number, index: number, identity: string): Uint8Array {
  return fields(["totient/org/invite", chain, realm, ballot, index, identity]);
}

const leaf = (pub: Uint8Array) => sha256(concat([new Uint8Array([0]), pub]));
const node = (l: Uint8Array, r: Uint8Array) => sha256(concat([new Uint8Array([1]), l, r]));

/** The Merkle root of pubs and the proof (hex siblings, leaf first) of each. */
export function merkle(pubs: Uint8Array[]): { root: string; proofs: string[] } {
  let width = 1;
  while (width < pubs.length) width *= 2;
  const levels = [Array.from({ length: width }, (_, i) => (i < pubs.length ? leaf(pubs[i]) : new Uint8Array(32)))];
  while (levels[levels.length - 1].length > 1) {
    const l = levels[levels.length - 1];
    levels.push(Array.from({ length: l.length / 2 }, (_, i) => node(l[2 * i], l[2 * i + 1])));
  }
  const proofs = pubs.map((_, i) =>
    levels
      .slice(0, -1)
      .map((l, d) => toHex(l[(i >> d) ^ 1]))
      .join(""),
  );
  return { root: toHex(levels[levels.length - 1][0]), proofs };
}

/** Whether pub is invite number index under root (realm Invited). */
export function invited(root: string, invites: number, index: number, pub: Uint8Array, proof: string): boolean {
  if (!Number.isSafeInteger(index) || index < 0 || index >= invites) return false;
  let h = leaf(pub);
  let i = index;
  let at = 0;
  for (let width = 1; width < invites; width *= 2) {
    const sib = proof.slice(at, at + 64);
    if (sib.length !== 64) return false;
    h = i % 2 === 0 ? node(h, fromHex(sib)) : node(fromHex(sib), h);
    i = Math.floor(i / 2);
    at += 64;
  }
  return at === proof.length && toHex(h) === root;
}

/** Makes n invite keys. */
export function makeInvites(n: number): { root: string; keys: { sk: string; proof: string }[] } {
  const sks = Array.from({ length: n }, () => ed25519.utils.randomSecretKey());
  const { root, proofs } = merkle(sks.map((sk) => ed25519.getPublicKey(sk)));
  return { root, keys: sks.map((sk, i) => ({ sk: toHex(sk), proof: proofs[i] })) };
}

function unb64url(s: string): Uint8Array {
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}

/** The part of an invite link after the #. */
export function inviteFragment(v: Invite): string {
  return `i=${v.ballot}.${v.index}.${b64url(fromHex(v.sk))}.${b64url(fromHex(v.proof))}`;
}

export function parseInvite(hash: string): Invite | null {
  const m = /^#?i=(\d{1,7})\.(\d{1,4})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43,427})$/.exec(hash);
  if (!m) return null;
  try {
    const proof = toHex(unb64url(m[4]));
    return proof.length % 64 ? null : { ballot: Number(m[1]), index: Number(m[2]), sk: toHex(unb64url(m[3])), proof };
  } catch {
    return null;
  }
}

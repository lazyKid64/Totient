#!/usr/bin/env node
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ed25519 } from "../web/node_modules/@noble/curves/ed25519.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHAIN = "dev";
const LOGIN = "gno.land/r/nym-totient000/totient/v2";
// The realm whose path the session signatures name (ACCOUNT_PATH=... for the
// original testnet realm, gno.land/r/nym-totient000/totient/account).
const ACCOUNT = process.env.ACCOUNT_PATH ?? "gno.land/r/nym-totient000/totient/account/v2";
const OUT_DIR = ACCOUNT.replace(/^gno\.land\//, "gno/");

const v2Txt = fs.readFileSync(path.join(ROOT, "gno/r/nym-totient000/totient/v2/fixtures_test.gno"), "utf8");
function grab(name) {
  const m = v2Txt.match(new RegExp(`\\b${name}\\s*=\\s*("[^"]*"|\\d+)`));
  if (!m) throw new Error(`missing ${name} in v2/fixtures_test.gno`);
  return m[1].startsWith('"') ? JSON.parse(m[1]) : Number(m[1]);
}

function field(buf) {
  const out = Buffer.alloc(2 + buf.length);
  out.writeUInt16BE(buf.length, 0);
  buf.copy(out, 2);
  return out;
}

function u64be(n) {
  const out = Buffer.alloc(8);
  out.writeBigUInt64BE(BigInt(n), 0);
  return out;
}

function actionMsg(caller, action, seq, chain = CHAIN) {
  return Buffer.concat([
    field(Buffer.from("totient/v2/action")),
    field(Buffer.from(chain)),
    field(Buffer.from(LOGIN)),
    field(Buffer.from(caller)),
    field(Buffer.from(action)),
    field(u64be(seq)),
  ]);
}

function session(seed) {
  const sk = createHash("sha256").update(seed).digest();
  const pub = Buffer.from(ed25519.getPublicKey(sk));
  return { sk, pubHex: pub.toString("hex") };
}

function sign(sk, caller, action, seq) {
  return Buffer.from(ed25519.sign(actionMsg(caller, action, seq), sk)).toString("hex");
}

const A = session("session-a");
const B = session("session-b");
const walletX = grab("fxWalletX");
const walletY = grab("fxWalletY");
const aliceID = grab("fxAliceID");
const bobID = grab("fxBobID");

if (A.pubHex !== grab("fxPubA") || B.pubHex !== grab("fxPubB")) {
  throw new Error("session key mismatch with v2/fixtures_test.gno");
}

const consts = [
  ["fxNow", grab("fxNow")],
  ["fxSessExp", grab("fxSessExp")],
  ["fxModulus", grab("fxModulus")],
  ["fxAliceID", aliceID],
  ["fxBobID", bobID],
  ["fxPubA", A.pubHex],
  ["fxPubB", B.pubHex],
  ["fxPubC", grab("fxPubC")],
  ["fxWalletX", walletX],
  ["fxWalletY", walletY],
  ["fxTokAliceA", grab("fxTokA")],
  ["fxTokBobB", grab("fxTokBobB")],
  ["fxLinkAliceX", grab("fxLinkAliceX")],
  ["fxSendA0Y", sign(A.sk, ACCOUNT, `account:send:${walletY}:1500000`, 0)],
  ["fxSendA0YDirect", sign(A.sk, "", `account:send:${walletY}:1500000`, 0)],
  ["fxPayA1Bob", sign(A.sk, ACCOUNT, `account:pay:${bobID}:400000`, 1)],
  // seq 2 panics in Transfer after Authorize inside gno test revive(), consuming seq 2 in test memory:
  ["fxPayA2OverCap", sign(A.sk, ACCOUNT, `account:pay:${bobID}:200000`, 2)],
  ["fxPayA3ExactCap", sign(A.sk, ACCOUNT, `account:pay:${bobID}:100000`, 3)],
  ["fxPayA4Self", sign(A.sk, ACCOUNT, `account:pay:${aliceID}:50000`, 4)],
  ["fxPayB0Alice50k", sign(B.sk, ACCOUNT, `account:pay:${aliceID}:50000`, 0)],
  ["fxPayB1Alice50k", sign(B.sk, ACCOUNT, `account:pay:${aliceID}:50000`, 1)],
  ["fxSendB0TooMuch", sign(B.sk, ACCOUNT, `account:send:${walletY}:5000000`, 0)],
];

// Claim links: one-off link keys, the link signature over an identity, and
// session signatures of claim, gift and ungift actions for sequence numbers 0..31
// (tests pick the session's next sequence at run time).
function claimMsg(linkPub, identity) {
  return Buffer.concat([
    field(Buffer.from("totient/account/claim")),
    field(Buffer.from(CHAIN)),
    field(Buffer.from(ACCOUNT)),
    field(Buffer.from(linkPub)),
    field(Buffer.from(identity)),
  ]);
}
const links = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`L${n}`, session(`link-${n}`)]));
const linkSig = (L, id) => Buffer.from(ed25519.sign(claimMsg(L.pubHex, id), L.sk)).toString("hex");
for (const [n, L] of Object.entries(links)) consts.push([`fx${n}`, L.pubHex]);
consts.push(["fxL1SigAlice", linkSig(links.L1, aliceID)]);
consts.push(["fxL1SigBob", linkSig(links.L1, bobID)]);
consts.push(["fxL4SigBob", linkSig(links.L4, bobID)]);
consts.push(["fxL3SigAlice", linkSig(links.L3, aliceID)]);
consts.push(["fxL2SigAlice", linkSig(links.L2, aliceID)]);
consts.push(["fxL6SigAlice", linkSig(links.L6, aliceID)]);
const SEQS = 32;
const seqSigs = (S, L, act = `account:claim:${L.pubHex}`) => Array.from({ length: SEQS }, (_, q) => sign(S.sk, ACCOUNT, act, q));
const arrays = [
  ["fxClaimL1A", seqSigs(A, links.L1)],
  ["fxClaimL1B", seqSigs(B, links.L1)],
  ["fxClaimL2A", seqSigs(A, links.L2)],
  ["fxClaimL3A", seqSigs(A, links.L3)],
  ["fxClaimL4B", seqSigs(B, links.L4)],
  ["fxClaimL6A", seqSigs(A, links.L6)],
  ["fxGiftL5B", seqSigs(B, links.L5, `account:gift:${links.L5.pubHex}:300000:86400`)],
  ["fxGiftL6B", seqSigs(B, links.L6, `account:gift:${links.L6.pubHex}:200000:86400`)],
  ["fxGiftL7A", seqSigs(A, links.L7, `account:gift:${links.L7.pubHex}:5000000:86400`)],
  ["fxGiftL7B", seqSigs(B, links.L7, `account:gift:${links.L7.pubHex}:5000000:86400`)],
  ["fxUngiftL5A", seqSigs(A, links.L5, `account:ungift:${links.L5.pubHex}`)],
  ["fxUngiftL5B", seqSigs(B, links.L5, `account:ungift:${links.L5.pubHex}`)],
];

const lines = ["// Code generated by tools/gen_account_tests.mjs. DO NOT EDIT.\n\npackage account_test\n\nconst ("];
for (const [k, v] of consts) lines.push(`\t${k} = ${typeof v === "string" ? JSON.stringify(v) : v}`);
lines.push(")\n");
lines.push("var (");
for (const [k, v] of arrays) lines.push(`\t${k} = []string{\n${v.map((x) => `\t\t${JSON.stringify(x)},`).join("\n")}\n\t}`);
lines.push(")\n");

fs.writeFileSync(path.join(ROOT, OUT_DIR, "fixtures_test.gno"), lines.join("\n"));
console.log(`wrote ${OUT_DIR}/fixtures_test.gno`);

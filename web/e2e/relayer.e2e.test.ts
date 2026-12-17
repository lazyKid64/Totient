// End-to-end: the real web server and relayer against a real gno.land node
// (gnodev). Run with scripts/web-e2e.sh, which starts both and sets the env.
import { beforeAll, describe, expect, it } from "vitest";
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";
import { ed25519 } from "@noble/curves/ed25519.js";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { CLIENT_ID, LINK_SUFFIX, REALMS, VERSION } from "@/lib/config";
import {
  actionMessage,
  cancelGiftAction,
  claimAction,
  claimMessage,
  fromHex,
  giftAction,
  identityOf,
  loginNonce,
  sendAccountAction,
  toHex,
  transferAccountAction,
  voteAction,
} from "@/lib/encoding";
import { createAction, inviteMessage, makeInvites, orgVoteAction } from "@/lib/org";
import { releaseAudience } from "@/lib/repo";

const WEB = process.env.E2E_WEB ?? "http://127.0.0.1:3100";
const RPC = process.env.E2E_RPC ?? "http://127.0.0.1:26657";
const CHAIN = process.env.NEXT_PUBLIC_CHAIN_ID ?? "dev";
const JWKS_PORT = Number(process.env.E2E_JWKS_PORT ?? 3199);
// gnodev's well-known test1 account (public test mnemonic, holds no value).
const TEST1 =
  "source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast";

let priv: CryptoKey;
let wallet: GnoWallet;
let alice: { sk: Uint8Array; pub: string; exp: number } | null = null;
let aliceToken = "";
const fee = { gas_wanted: BigInt(50_000_000), gas_fee: "100000ugnot" };
const now = () => Math.floor(Date.now() / 1000);
// E2E_GAS=<file> appends the gas each relayed call used (for the README's table).
const gas = (what: string, used: unknown) => {
  if (process.env.E2E_GAS) appendFileSync(process.env.E2E_GAS, `${VERSION} ${what}: ${used}\n`);
};

function session() {
  const sk = ed25519.utils.randomSecretKey();
  return { sk, pub: toHex(ed25519.getPublicKey(sk)), exp: now() + 1200 };
}

function sign(sk: Uint8Array, caller: string, action: string, seq: number) {
  return toHex(ed25519.sign(actionMessage(CHAIN, REALMS.login, caller, action, seq), sk));
}

async function vote(body: Record<string, unknown>) {
  const r = await fetch(`${WEB}/api/vote`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.0.1.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() };
}

function token(pub: string, exp: number, sub = "110169484474386276334", realm: string = REALMS.login) {
  return new SignJWT({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub,
    iat: now() - 10,
    exp: now() + 3000,
    nonce: loginNonce(CHAIN, realm, fromHex(pub), exp),
  })
    .setProtectedHeader({ alg: "RS256", kid: "e2e-k1", typ: "JWT" })
    .sign(priv);
}

async function login(t: string, pub: string, exp: number) {
  const r = await fetch(`${WEB}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify({ token: t, sessionPub: pub, sessionExpiry: exp }),
  });
  return { status: r.status, body: await r.json() };
}

beforeAll(async () => {
  const kp = await generateKeyPair("RS256", { modulusLength: 2048, extractable: true });
  priv = kp.privateKey;
  const jwk = { ...(await exportJWK(kp.publicKey)), kid: "e2e-k1", alg: "RS256", use: "sig" };
  createServer((_, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  })
    .listen(JWKS_PORT, "127.0.0.1")
    .unref();
  // Register the test key on chain, as an attester would for Google's keys.
  wallet = await GnoWallet.fromMnemonic(TEST1);
  wallet.connect(await GnoJSONRPCProvider.create(RPC));
  const n = Buffer.from(jwk.n!, "base64url").toString("hex");
  await wallet.callMethod(REALMS.keys, "ProposeKey", ["e2e-k1", n], TransactionEndpoint.BROADCAST_TX_COMMIT, undefined, undefined, fee);
  if (REALMS.repo) {
    await wallet.callMethod(REALMS.repo, "ApproveKey", ["e2e-k1", n], TransactionEndpoint.BROADCAST_TX_COMMIT, undefined, undefined, fee);
  }
  await wallet.callMethod(
    REALMS.poll,
    "CreatePoll",
    ["E2E: best chain?", "Gno|Other", "3600"],
    TransactionEndpoint.BROADCAST_TX_COMMIT,
    undefined,
    undefined,
    fee,
  );
}, 60_000);

describe("web relayer against a real node", () => {
  it("signs in, reads the session back, and refuses replays", async () => {
    const s = session();
    const t = await token(s.pub, s.exp);
    const r = await login(t, s.pub, s.exp);
    expect(r.body).toMatchObject({ ok: true });
    expect(r.body.identity).toBe(identityOf("https://accounts.google.com", CLIENT_ID, "110169484474386276334"));
    gas("Login", r.body.gasUsed);
    expect(r.body.gasUsed).toBeGreaterThan(1_000_000);
    expect(r.body.gasUsed).toBeLessThan(30_000_000);

    const q = await (await fetch(`${WEB}/api/session?pub=${s.pub}`)).json();
    expect(q).toMatchObject({ ok: true, session: { identity: r.body.identity, expires: s.exp, nextSeq: 0 } });

    const again = await login(t, s.pub, s.exp);
    expect(again.status).toBe(409);
    alice = s;
    aliceToken = t;
  }, 60_000);

  it("votes with the session key, once per Google account", async () => {
    const s = alice!;
    const polls = (await (await fetch(`${WEB}/api/polls`)).json()).polls;
    expect(polls[0]).toMatchObject({ id: 1, question: "E2E: best chain?", options: ["Gno", "Other"], counts: [0, 0], open: true });

    // Wrong sequence, then a signature for another option: refused before paying.
    expect(
      (await vote({ pollId: 1, option: 0, sessionPub: s.pub, seq: 1, sig: sign(s.sk, REALMS.poll, voteAction(1, 0), 1) })).status,
    ).toBe(409);
    const bad = await vote({ pollId: 1, option: 1, sessionPub: s.pub, seq: 0, sig: sign(s.sk, REALMS.poll, voteAction(1, 0), 0) });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/signature/);

    const ok = await vote({ pollId: 1, option: 0, sessionPub: s.pub, seq: 0, sig: sign(s.sk, REALMS.poll, voteAction(1, 0), 0) });
    expect(ok.body).toMatchObject({ ok: true });
    gas("Vote", ok.body.gasUsed);
    expect(ok.body.gasUsed).toBeLessThan(20_000_000);
    const after = (await (await fetch(`${WEB}/api/polls`)).json()).polls[0];
    expect(after.counts).toEqual([1, 0]);

    // Same account, next sequence: refused as a double vote.
    const twice = await vote({ pollId: 1, option: 1, sessionPub: s.pub, seq: 1, sig: sign(s.sk, REALMS.poll, voteAction(1, 1), 1) });
    expect(twice.status).toBe(409);
    expect(twice.body.error).toMatch(/already voted/);
  }, 60_000);

  it("links a wallet", async () => {
    const s = alice!;
    const addr = await wallet.getAddress();
    let fn = "LinkAddress";
    let args: string[];
    if (VERSION === "v2") {
      // v2: a fresh Google token whose nonce names the wallet, sent by the wallet.
      const k = session();
      const t = await token(k.pub, k.exp, "110169484474386276334", REALMS.login + LINK_SUFFIX + addr);
      // A session signature alone (the v1 way) no longer links anything.
      fn = "LinkWallet";
      args = [t, k.pub, String(k.exp)];
    } else {
      const q = await (await fetch(`${WEB}/api/session?pub=${s.pub}`)).json();
      const seq = q.session.nextSeq;
      args = [s.pub, String(seq), sign(s.sk, "", `totient:link:${addr}`, seq)];
    }
    const r = await wallet.callMethod(REALMS.login, fn, args, TransactionEndpoint.BROADCAST_TX_COMMIT, undefined, undefined, fee);
    gas(fn, r.deliver_tx.GasUsed);
    expect(r.deliver_tx.ResponseBase.Error).toBeFalsy();
    const p = await GnoJSONRPCProvider.create(RPC);
    const out = await p.evaluateExpression(REALMS.login, `IdentityOf("${addr}")`);
    expect(out).toContain(identityOf("https://accounts.google.com", CLIENT_ID, "110169484474386276334"));
  }, 60_000);

  it("signs the guestbook and shows everything the chain knows about the account", async () => {
    const s = alice!;
    const seq = (await (await fetch(`${WEB}/api/session?pub=${s.pub}`)).json()).session.nextSeq;
    const post = (body: Record<string, unknown>) =>
      fetch(`${WEB}/api/guestbook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    // A signature for another message is refused before paying gas.
    const bad = await post({ message: "hello", sessionPub: s.pub, seq, sig: sign(s.sk, REALMS.guestbook, "guestbook:other", seq) });
    expect(bad.status).toBe(400);
    const r = await (
      await post({ message: " hello | <gno> ", sessionPub: s.pub, seq, sig: sign(s.sk, REALMS.guestbook, "guestbook:hello | <gno>", seq) })
    ).json();
    expect(r).toMatchObject({ ok: true });
    gas("Guestbook Sign", r.gasUsed);
    expect(r.gasUsed).toBeLessThan(20_000_000);
    const gb = await (await fetch(`${WEB}/api/guestbook`)).json();
    expect(gb).toMatchObject({ ok: true, count: 1, entries: [{ message: "hello | <gno>" }] });

    const me = await (await fetch(`${WEB}/api/me?pub=${s.pub}`)).json();
    expect(me).toMatchObject({ ok: true, wallet: await wallet.getAddress(), guestbook: "hello | <gno>", voted: ["E2E: best chain?"] });
    expect(me.session.nextSeq).toBe(seq + 1);

    const rel = await (await fetch(`${WEB}/api/relayer`)).json();
    expect(rel).toMatchObject({ ok: true, address: await wallet.getAddress() });
    expect(rel.balance).toBeGreaterThan(0);
  }, 60_000);

  it("lets the user try real attacks with their own session, and the chain refuses each", async () => {
    const s = alice!;
    const brk = async (body: Record<string, unknown>) => {
      const r = await fetch(`${WEB}/api/break`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": `10.0.2.${Math.floor(Math.random() * 250)}` },
        body: JSON.stringify(body),
      });
      return { status: r.status, body: await r.json() };
    };
    const before = (await (await fetch(`${WEB}/api/session?pub=${s.pub}`)).json()).session.nextSeq;

    const replay = await brk({ kind: "replay", token: aliceToken, sessionPub: s.pub, sessionExpiry: s.exp });
    expect(replay.body).toMatchObject({ ok: true, refused: true });
    expect(replay.body.reason).toMatch(/token already used \(rule 16\)/);

    const reuse = await brk({
      kind: "reuse",
      pollId: 1,
      option: 0,
      sessionPub: s.pub,
      seq: 0,
      sig: sign(s.sk, REALMS.poll, voteAction(1, 0), 0),
    });
    expect(reuse.body).toMatchObject({ ok: true, refused: true });
    expect(reuse.body.reason).toMatch(/wrong sequence number \(rule 18\)/);

    // The route refuses to relay a signature that has not been spent: it only sends attacks.
    const fresh = await brk({
      kind: "reuse",
      pollId: 1,
      option: 1,
      sessionPub: s.pub,
      seq: before,
      sig: sign(s.sk, REALMS.poll, voteAction(1, 1), before),
    });
    expect(fresh.status).toBe(409);

    const msg = "signed for the poll, sent to the guestbook";
    const cross = await brk({
      kind: "cross",
      message: msg,
      sessionPub: s.pub,
      seq: before,
      sig: sign(s.sk, REALMS.poll, "guestbook:" + msg, before),
    });
    expect(cross.body).toMatchObject({ ok: true, refused: true });
    expect(cross.body.reason).toMatch(/bad session signature \(rule 18\)/);
    // A properly signed guestbook entry is not an attack, so it is not relayed here.
    const notAttack = await brk({
      kind: "cross",
      message: msg,
      sessionPub: s.pub,
      seq: before,
      sig: sign(s.sk, REALMS.guestbook, "guestbook:" + msg, before),
    });
    expect(notAttack.status).toBe(400);

    // Nothing moved: refused transactions change no state.
    expect((await (await fetch(`${WEB}/api/session?pub=${s.pub}`)).json()).session.nextSeq).toBe(before);
    expect((await (await fetch(`${WEB}/api/guestbook`)).json()).count).toBe(1);
  }, 90_000);

  it("refuses a token bound to another session key before paying gas", async () => {
    const a = session();
    const b = session();
    const r = await login(await token(a.pub, a.exp), b.pub, b.exp);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/nonce/);
  });

  it("runs an Attack Lab attack on chain and shows the key registry", async () => {
    const r = await fetch(`${WEB}/api/lab`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: 3 }),
    });
    const b = await r.json();
    expect(b).toMatchObject({ ok: true, id: 3 });
    expect(b.result).toMatch(/^rejected: .*less than the modulus/);
    const lab = (await (await fetch(`${WEB}/api/lab`)).json()).lab;
    expect(lab.forgeries).toBe(0);
    expect(lab.attacks[3]).toMatchObject({ runs: 1, ok: true });
    expect((await fetch(`${WEB}/api/lab`, { method: "POST", body: JSON.stringify({ id: 999 }) })).status).toBe(400);

    const keys = (await (await fetch(`${WEB}/api/keys`)).json()).registry;
    expect(keys.keys).toEqual(expect.arrayContaining([expect.objectContaining({ kid: "e2e-k1", status: "active", approvals: 1 })]));
  }, 60_000);

  it("refuses unknown session lookups and bad input", async () => {
    const q = await (await fetch(`${WEB}/api/session?pub=${"cd".repeat(32)}`)).json();
    expect(q).toEqual({ ok: true, session: null });
    expect((await fetch(`${WEB}/api/session?pub=xyz`)).status).toBe(400);
    expect((await login("x.y.z", "00", 1)).status).toBe(400);
  });

  it.runIf(VERSION === "v2")(
    "ends a session on chain with Logout",
    async () => {
      const s = session();
      const t = await token(s.pub, s.exp, "104857600000000000099");
      expect((await login(t, s.pub, s.exp)).status).toBe(200);
      const seq = (await (await fetch(`${WEB}/api/session?pub=${s.pub}`)).json()).session.nextSeq;
      const out = async (sig: string) =>
        fetch(`${WEB}/api/logout`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": `10.0.3.${Math.floor(Math.random() * 250)}` },
          body: JSON.stringify({ sessionPub: s.pub, seq, sig }),
        });
      expect((await out(sign(s.sk, "", "totient:logouT", seq))).status).toBe(400);
      const ok = await (await out(sign(s.sk, "", "totient:logout", seq))).json();
      gas("Logout", ok.gasUsed);
      expect(ok).toMatchObject({ ok: true });
      expect((await (await fetch(`${WEB}/api/session?pub=${s.pub}`)).json()).session).toBeFalsy();
    },
    60_000,
  );

  it.runIf(VERSION === "v2" && REALMS.account !== "")(
    "funds a Totient Account with a wallet, then pays and sends with the session key",
    async () => {
      const subA = "104857600000000000201";
      const subB = "104857600000000000202";
      const s = session();
      expect((await login(await token(s.pub, s.exp, subA), s.pub, s.exp)).status).toBe(200);
      const b = session();
      expect((await login(await token(b.pub, b.exp, subB), b.pub, b.exp)).status).toBe(200);
      const idA = identityOf("https://accounts.google.com", CLIENT_ID, subA);
      const idB = identityOf("https://accounts.google.com", CLIENT_ID, subB);
      const acct = async (q = "") => (await fetch(`${WEB}/api/account${q}`)).json();

      // A wallet deposits 1 GNOT to Alice's identity (the share-link flow).
      const dep = await wallet.callMethod(
        REALMS.account,
        "Deposit",
        [idA],
        TransactionEndpoint.BROADCAST_TX_COMMIT,
        new Map([["ugnot", 1_000_000]]),
        undefined,
        fee,
      );
      expect(dep.deliver_tx?.ResponseBase?.Error ?? null).toBeFalsy();
      gas("Account Deposit", dep.deliver_tx?.GasUsed);
      expect(await acct(`?id=${idA}`)).toMatchObject({ ok: true, balance: 1_000_000, known: true });
      // The page asks this before letting a wallet deposit to an identity.
      expect((await acct(`?id=${"77".repeat(32)}`)).known).toBe(false);

      const post = async (body: Record<string, unknown>) => {
        const r = await fetch(`${WEB}/api/account`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": `10.0.4.${Math.floor(Math.random() * 250)}` },
          body: JSON.stringify(body),
        });
        return { status: r.status, body: await r.json() };
      };
      const pay = (mode: "send" | "transfer", to: string, amount: number, seq: number) =>
        post({
          mode,
          to,
          amount,
          sessionPub: s.pub,
          seq,
          sig: sign(s.sk, REALMS.account, mode === "send" ? sendAccountAction(to, amount) : transferAccountAction(to, amount), seq),
        });

      // An identity nobody has signed in with is refused before paying gas.
      const ghost = await pay("transfer", "77".repeat(32), 100_000, 0);
      expect(ghost.status).toBe(409);
      expect(ghost.body.error).toMatch(/has ever signed in/);
      // A relayer that changes the amount breaks the signature.
      const forged = await post({
        mode: "transfer",
        to: idB,
        amount: 900_000,
        sessionPub: s.pub,
        seq: 0,
        sig: sign(s.sk, REALMS.account, transferAccountAction(idB, 100_000), 0),
      });
      expect(forged.status).toBe(400);

      const t = await pay("transfer", idB, 200_000, 0);
      expect(t.body).toMatchObject({ ok: true });
      gas("Account Transfer", t.body.gasUsed);
      expect((await acct(`?id=${idB}`)).balance).toBe(200_000);

      const dest = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5zt3w6mdyjr";
      const provider = await GnoJSONRPCProvider.create(RPC);
      const before = await provider.getBalance(dest, "ugnot");
      const out = await pay("send", dest, 300_000, 1);
      expect(out.body).toMatchObject({ ok: true });
      gas("Account Send", out.body.gasUsed);
      expect((await provider.getBalance(dest, "ugnot")) - before).toBe(300_000);

      const after = await acct(`?id=${idA}&pub=${s.pub}`);
      expect(after).toMatchObject({ balance: 500_000, sessionSpent: 500_000 });
      expect(after.stats).toMatchObject({ maxTotalEscrow: 25_000_000, totalEscrowed: 700_000, deposits: 1, sends: 1, transfers: 1 });
    },
    120_000,
  );

  it.runIf(VERSION === "v2" && REALMS.account !== "")(
    "gifts GNOT by link: funded from an account or a wallet, claimed by a new Google user, or taken back",
    async () => {
      const subC = "104857600000000000301";
      const subD = "104857600000000000302";
      const c = session();
      expect((await login(await token(c.pub, c.exp, subC), c.pub, c.exp)).status).toBe(200);
      const d = session();
      expect((await login(await token(d.pub, d.exp, subD), d.pub, d.exp)).status).toBe(200);
      const idC = identityOf("https://accounts.google.com", CLIENT_ID, subC);
      const idD = identityOf("https://accounts.google.com", CLIENT_ID, subD);
      const bal = async (id: string) => (await (await fetch(`${WEB}/api/account?id=${id}`)).json()).balance as number;
      const seqOf = async (pub: string) => (await (await fetch(`${WEB}/api/session?pub=${pub}`)).json()).session.nextSeq as number;
      const post = async (body: Record<string, unknown>) => {
        const r = await fetch(`${WEB}/api/claim`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": `10.0.5.${Math.floor(Math.random() * 250)}` },
          body: JSON.stringify(body),
        });
        return { status: r.status, body: await r.json() };
      };
      const linkKey = () => {
        const sk = ed25519.utils.randomSecretKey();
        return { sk, pub: toHex(ed25519.getPublicKey(sk)) };
      };
      const claimBody = async (S: typeof c, id: string, L: { sk: Uint8Array; pub: string }, signFor = id) => {
        const seq = await seqOf(S.pub);
        return {
          mode: "claim",
          link: L.pub,
          linkSig: toHex(ed25519.sign(claimMessage(CHAIN, REALMS.account, L.pub, signFor), L.sk)),
          sessionPub: S.pub,
          seq,
          sig: sign(S.sk, REALMS.account, claimAction(L.pub), seq),
        };
      };

      // C's account is funded by a wallet, then C gifts 0.3 GNOT by link with no wallet.
      const dep = await wallet.callMethod(
        REALMS.account,
        "Deposit",
        [idC],
        TransactionEndpoint.BROADCAST_TX_COMMIT,
        new Map([["ugnot", 1_000_000]]),
        undefined,
        fee,
      );
      expect(dep.deliver_tx?.ResponseBase?.Error ?? null).toBeFalsy();
      const L1 = linkKey();
      let seq = await seqOf(c.pub);
      const gift = await post({
        mode: "gift",
        link: L1.pub,
        amount: 300_000,
        ttl: 86_400,
        sessionPub: c.pub,
        seq,
        sig: sign(c.sk, REALMS.account, giftAction(L1.pub, 300_000, 86_400), seq),
      });
      expect(gift.body).toMatchObject({ ok: true });
      gas("Account GiftFromAccount", gift.body.gasUsed);
      expect(await bal(idC)).toBe(700_000);
      const mine = await (await fetch(`${WEB}/api/claim?by=${idC}`)).json();
      expect(mine.claims).toEqual([expect.objectContaining({ link: L1.pub, status: "open", amount: 300_000, sender: idC })]);

      // D, a brand-new Google user, claims it. Someone else's link signature is refused before gas.
      const wrong = await post(await claimBody(d, idD, L1, idC));
      expect(wrong.status).toBe(400);
      expect(wrong.body.error).toMatch(/link signature/);
      const ok = await post(await claimBody(d, idD, L1));
      expect(ok.body).toMatchObject({ ok: true, identity: idD });
      gas("Account ClaimGift", ok.body.gasUsed);
      expect(await bal(idD)).toBe(300_000);
      const again = await post(await claimBody(d, idD, L1));
      expect(again.status).toBe(409);
      expect((await (await fetch(`${WEB}/api/claim?link=${L1.pub}`)).json()).claim).toEqual({ status: "used" });

      // A gift C takes back returns to C's account.
      const L2 = linkKey();
      seq = await seqOf(c.pub);
      expect(
        (
          await post({
            mode: "gift",
            link: L2.pub,
            amount: 200_000,
            ttl: 3600,
            sessionPub: c.pub,
            seq,
            sig: sign(c.sk, REALMS.account, giftAction(L2.pub, 200_000, 3600), seq),
          })
        ).body,
      ).toMatchObject({ ok: true });
      seq = await seqOf(d.pub);
      const notYours = await post({
        mode: "ungift",
        link: L2.pub,
        sessionPub: d.pub,
        seq,
        sig: sign(d.sk, REALMS.account, cancelGiftAction(L2.pub), seq),
      });
      expect(notYours.status).toBe(403);
      seq = await seqOf(c.pub);
      const back = await post({
        mode: "ungift",
        link: L2.pub,
        sessionPub: c.pub,
        seq,
        sig: sign(c.sk, REALMS.account, cancelGiftAction(L2.pub), seq),
      });
      expect(back.body).toMatchObject({ ok: true });
      expect(await bal(idC)).toBe(700_000);

      // A wallet can fund a link too; D claims that one as well.
      const L3 = linkKey();
      const made = await wallet.callMethod(
        REALMS.account,
        "CreateClaim",
        [L3.pub, "86400"],
        TransactionEndpoint.BROADCAST_TX_COMMIT,
        new Map([["ugnot", 250_000]]),
        undefined,
        fee,
      );
      expect(made.deliver_tx?.ResponseBase?.Error ?? null).toBeFalsy();
      gas("Account CreateClaim", made.deliver_tx?.GasUsed);
      expect((await post(await claimBody(d, idD, L3))).body).toMatchObject({ ok: true });
      expect(await bal(idD)).toBe(550_000);
      const stats = (await (await fetch(`${WEB}/api/account`)).json()).stats;
      expect(stats).toMatchObject({ openClaims: 0, claimsMade: 3, claimsDone: 2 });
    },
    180_000,
  );

  it.runIf(REALMS.org)(
    "runs a company vote: only invited people, each invite and account once",
    async () => {
      const people = await Promise.all(
        ["210000000000000000001", "210000000000000000002", "210000000000000000003"].map(async (sub) => {
          const s = session();
          const r = await login(await token(s.pub, s.exp, sub), s.pub, s.exp);
          expect(r.body).toMatchObject({ ok: true });
          return { ...s, id: r.body.identity as string, seq: 0 };
        }),
      );
      const [boss, ann, ben] = people;
      const post = async (body: Record<string, unknown>) => {
        const r = await fetch(`${WEB}/api/org`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": `10.0.5.${Math.floor(Math.random() * 250)}` },
          body: JSON.stringify(body),
        });
        return { status: r.status, body: await r.json() };
      };
      const { root, keys } = makeInvites(5);
      const b = { org: "Acme", question: 'Move the "office"?', options: ["Yes", "No"], root, invites: 5, duration: 3600 };
      const create = { mode: "create", ...b, sessionPub: boss.pub, seq: 0, sig: sign(boss.sk, REALMS.org, createAction(b), 0) };
      expect((await post({ ...create, org: "Evil" })).status).toBe(400);
      const made = await post(create);
      expect(made.body).toMatchObject({ ok: true, id: 1 });
      gas("Org Create", made.body.gasUsed);

      type Person = (typeof people)[number];
      const ballot = (p: Person, index: number, option: number, signFor = p.id) => {
        const sk = fromHex(keys[index].sk);
        return {
          mode: "vote",
          id: 1,
          option,
          index,
          invitePub: toHex(ed25519.getPublicKey(sk)),
          proof: keys[index].proof,
          inviteSig: toHex(ed25519.sign(inviteMessage(CHAIN, REALMS.org, 1, index, signFor), sk)),
          sessionPub: p.pub,
          seq: p.seq,
          sig: sign(p.sk, REALMS.org, orgVoteAction(1, option, index), p.seq),
        };
      };
      // An invite key that was never issued, an invite signed for somebody else.
      const own = ballot(ann, 1, 0);
      const fake = { ...own, invitePub: ann.pub, inviteSig: toHex(ed25519.sign(inviteMessage(CHAIN, REALMS.org, 1, 1, ann.id), ann.sk)) };
      expect(await post(fake)).toMatchObject({ status: 403, body: { error: expect.stringMatching(/not for this vote/) } });
      expect(await post(ballot(ann, 1, 0, ben.id))).toMatchObject({ status: 403, body: { error: expect.stringMatching(/did not sign/) } });

      const ok = await post(own);
      expect(ok.body).toMatchObject({ ok: true });
      gas("Org Vote", ok.body.gasUsed);
      ann.seq = 1;
      expect(await post(ballot(ann, 2, 0))).toMatchObject({ status: 409, body: { error: expect.stringMatching(/already voted/) } });
      expect(await post(ballot(ben, 1, 1))).toMatchObject({ status: 409, body: { error: expect.stringMatching(/already used/) } });
      // The chain itself refuses the same two, without the website's checks.
      const raw = async (v: ReturnType<typeof ballot>) =>
        wallet
          .callMethod(
            REALMS.org,
            "Vote",
            [String(v.id), String(v.option), String(v.index), v.invitePub, v.proof, v.inviteSig, v.sessionPub, String(v.seq), v.sig],
            TransactionEndpoint.BROADCAST_TX_COMMIT,
            undefined,
            undefined,
            fee,
          )
          .then(
            (r) => JSON.stringify(r.deliver_tx),
            (e) => `${(e as Error).message} ${(e as { log?: string }).log ?? ""}`,
          );
      expect(await raw(ballot(ann, 2, 0))).toMatch(/already voted/);
      expect(await raw(ballot(ben, 1, 1))).toMatch(/already used/);
      expect((await post(ballot(ben, 4, 1))).body).toMatchObject({ ok: true });

      const q = await (await fetch(`${WEB}/api/org?id=1&index=4`)).json();
      expect(q).toMatchObject({
        ok: true,
        used: true,
        ballot: { org: "Acme", question: 'Move the "office"?', counts: [1, 1], invites: 5 },
      });
      expect((await fetch(`${WEB}/api/org?id=99`)).status).toBe(404);
    },
    180_000,
  );

  it.runIf(REALMS.repo)(
    "records a GitHub release once, and only for the signed file",
    async () => {
      const name = "v1.0.0";
      const digest = "ab".repeat(32);
      const run = (claims: Record<string, unknown> = {}) =>
        new SignJWT({
          iss: "https://token.actions.githubusercontent.com",
          aud: releaseAudience(name, digest),
          sub: "repo:acme/app:ref:refs/tags/v1.0.0",
          jti: crypto.randomUUID(),
          iat: now(),
          nbf: now() - 300,
          exp: now() + 300,
          repository: "acme/app",
          repository_id: "1001",
          repository_owner: "acme",
          repository_owner_id: "2002",
          actor: "octocat",
          actor_id: "3003",
          event_name: "push",
          ref: "refs/tags/v1.0.0",
          sha: "c".repeat(40),
          workflow_ref: "acme/app/.github/workflows/release.yml@refs/tags/v1.0.0",
          run_id: "4004",
          // The rest of what GitHub sends, so the gas is realistic.
          base_ref: "",
          check_run_id: "154254784125",
          head_ref: "",
          job_workflow_ref: "acme/app/.github/workflows/release.yml@refs/tags/v1.0.0",
          job_workflow_sha: "c".repeat(40),
          ref_protected: "false",
          ref_type: "tag",
          repository_visibility: "public",
          run_attempt: "1",
          run_number: "1",
          runner_environment: "github-hosted",
          workflow: "release",
          workflow_sha: "c".repeat(40),
          ...claims,
        })
          .setProtectedHeader({ alg: "RS256", kid: "e2e-k1", typ: "JWT", x5t: "abc" })
          .sign(priv);
      const post = async (body: Record<string, unknown>) => {
        const r = await fetch(`${WEB}/api/repo`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        return { status: r.status, body: await r.json() };
      };
      const t = await run();
      expect((await post({ token: t, name, digest: "cd".repeat(32) })).status).toBe(400);
      expect((await post({ token: await run({ event_name: "pull_request" }), name, digest })).status).toBe(400);
      const ok = await post({ token: t, name, digest });
      expect(ok.body).toMatchObject({ ok: true });
      gas("Repo Release", ok.body.gasUsed);
      expect((await post({ token: t, name, digest })).body.ok).toBe(false);
      const list = await (await fetch(`${WEB}/api/repo`)).json();
      expect(list.builds).toHaveLength(1);
      expect(list.builds[0]).toMatchObject({ name, digest, repository: "acme/app" });
    },
    60_000,
  );
});

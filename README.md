<p align="center">
  <a href="https://totient-phi.vercel.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="logo/totient-banner-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="logo/totient-banner-light.svg" />
      <img alt="Totient: Google sign-in verified on chain for Gno.land" src="logo/totient-banner-dark.svg" width="760" />
    </picture>
  </a>
</p>

<p align="center">
  <strong>Sign in with Google. Use Gno.land apps. No wallet, no seed phrase.</strong><br />
  Totient checks Google's RS256 signature inside a Gno realm, so any realm can trust which Google account is acting.
</p>

<p align="center">
  <a href="https://totient-phi.vercel.app"><strong>Open the app</strong></a> ·
  <a href="docs/INTEGRATE.md">Integrate</a> ·
  <a href="https://totient-phi.vercel.app/features">Features</a> ·
  <a href="https://totient-phi.vercel.app/check">Check a login</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="docs/DEPLOY.md">Deploy</a>
</p>

<p align="center">
  <img alt="Gno.land mainnet live" src="https://img.shields.io/badge/Gno.land-mainnet_live-050505?style=flat-square&labelColor=141418&color=6fd3a0" />
  <img alt="RS256 verify 5.11M gas" src="https://img.shields.io/badge/RS256_verify-5.11M_gas-050505?style=flat-square&labelColor=141418&color=f2f2f2" />
  <img alt="Wycheproof 259/259" src="https://img.shields.io/badge/Wycheproof_RSA-259%2F259-050505?style=flat-square&labelColor=141418&color=6fd3a0" />
  <img alt="Mutation checks 25/25" src="https://img.shields.io/badge/mutation_checks-25%2F25-050505?style=flat-square&labelColor=141418&color=f2f2f2" />
</p>

## Why Totient

Most people leave a web3 app at the "install a wallet, write down 12 words" step. Totient removes that step. A user signs in with the Google account they already have, and a Gno realm verifies the sign-in itself: no identity oracle, no custody, and no email or name on chain. When the user is ready for a wallet, they link it to the same identity and keep everything they did before.

| | |
| :--- | :--- |
| **What the user needs** | A Google account (`openid` scope only) |
| **RS256 verify on chain** | 5,105,715 gas, 0.17% of a block |
| **Sign-in** | 24.3M gas, once per hour-long session |
| **Each action after that** | About 10M gas, signed by a browser session key |
| **Rules checked on chain** | 20, each with its own error and test |

## Try it in 3 minutes

[Watch the 3-minute demo](https://youtu.be/ki_N0AQHWrE), or do it yourself on mainnet:

1. [Sign in with Google](https://totient-phi.vercel.app/app). No wallet or GNOT needed.
2. [Vote in the poll](https://totient-phi.vercel.app/poll), then try to vote again and watch the contract refuse it.
3. On [My Session](https://totient-phi.vercel.app/app#break), press "Try to break it" to replay your own login.
4. [Re-check your own login](https://totient-phi.vercel.app/check) in your browser.
5. [Run a forged token](https://totient-phi.vercel.app/lab) in the Attack Lab.

## Features

Each feature says what it does for a person, how it works underneath, and where the code is.

| Sign in | Use it | Build on it | Check it yourself |
| :--- | :--- | :--- | :--- |
| [Google sign-in on chain](#google-sign-in-on-chain) | [Polls](#polls-with-one-vote-per-google-account) | [One import for any realm](#one-import-for-any-realm) | [Attack Lab](#attack-lab) |
| [Session keys](#session-keys-instead-of-a-wallet) | [Company votes](#company-votes) | [Realm builder](#realm-builder) | [Re-check any login](#re-check-any-login) |
| [Private by default](#private-by-default) | [Totient Account](#totient-account) | [Reusable packages](#reusable-packages) | [Public proof](#public-proof) |
| [Optional wallet link](#optional-wallet-link) | [Gift links](#gift-links) | | [Google key registry](#google-key-registry) |
| [My Session](#my-session) | [Guestbook](#guestbook) | | [Key watch](#key-watch) |
| | [Gas paid by a relayer](#gas-paid-by-a-relayer) | | |

### Sign in

#### Google sign-in on chain

**What it does.** You press "Continue with Google" and you are signed in to Gno.land. No server or oracle vouches for you: the contract checks Google's signature itself.

**How it works**
1. The browser makes a session key and puts a hash of the chain, the login realm, that key and its expiry in the `nonce` of the Google request.
2. Google returns an ID token signed with RS256. The nonce is inside the signed part, so the token only works for that key, on that chain, in that realm.
3. `Login` parses the token strictly, looks up Google's public key in the on-chain registry, and computes `sig^65537 mod n` with Gno's native `crypto/modexp`.
4. It builds the full 256-byte block a correct signature must produce and compares every byte. It never parses the padding, which is what padding forgeries rely on.
5. It checks the issuer, audience, times and nonce, marks the nonce as used, and opens the session. If any rule fails, the transaction aborts and writes nothing.

**Code:** [`p/rs256`](gno/p/nym-totient000/rs256/rs256.gno), [`p/jwt`](gno/p/nym-totient000/jwt/jwt.gno), [`totient/v2`](gno/r/nym-totient000/totient/v2/v2.gno) · **Try it:** [/app](https://totient-phi.vercel.app/app)

#### Session keys instead of a wallet

**What it does.** After one sign-in you can vote, pay and post without approving each action in a wallet. The session ends by itself.

**How it works**
- The key is a WebCrypto Ed25519 key marked non-extractable and kept in IndexedDB. The page can ask it to sign, but no script can read it out. A browser without Ed25519 support falls back to a key held in that tab, and the page says so.
- The app asks for 30 minutes. The contract allows at most 1 hour and never longer than the Google token itself.
- Every action signs the chain, the login realm, **the realm being called**, the action text and a sequence number. `Authorize` reads the calling realm from the call frame, so a vote signature can't be spent in the guestbook.
- The sequence number goes up by one each time, so each signature works once.

**Code:** [`session.ts`](web/src/lib/session.ts), [`Authorize` in `totient/v2`](gno/r/nym-totient000/totient/v2/v2.gno)

#### Private by default

**What it does.** Your email, name and photo are never requested, so they can't reach the chain.

**How it works.** Totient asks Google only for the `openid` scope. Your identity is `SHA-256(issuer, client ID, account number)`, so it is the same on every visit and in every realm that imports Totient. Google's account number (`sub`) is still readable inside the public login transaction, so this is pseudonymous, not anonymous. The [roadmap](#roadmap-hiding-the-google-id) covers how we plan to hide it.

#### Optional wallet link

**What it does.** When you are ready for a wallet, you connect Adena to the same identity and keep your votes, balance and guestbook entry.

**How it works.** `LinkWallet` needs two things at once: a fresh Google sign-in whose nonce names that exact wallet, and a transaction sent by that wallet. A stolen session key can't link anything. A link lasts 90 days, the wallet can call `Unlink`, and other realms read it with `IdentityOf(address)`.

**Code:** [`LinkWallet.tsx`](web/src/components/LinkWallet.tsx), [`totient/v2`](gno/r/nym-totient000/totient/v2/v2.gno)

#### My Session

**What it does.** Shows your live session, your public record on chain (wallet, votes, guestbook entry) and a "Try to break it" panel. You can also end the session on chain.

**How it works.** The page reads the realms live. "Try to break it" sends real attacks made from your own session: your login token again, a used vote signature again, and a poll signature sent to the guestbook. The realm refuses each one. `Logout` needs a signature from the session key, so only you can end your session. Expired sessions are deleted in small batches at each login, and anyone can call `Prune` to clear more and take the freed storage deposit.

### Use it

#### Polls with one vote per Google account

**What it does.** Anyone with a Google account can vote, once per poll. Share a poll by link or QR code, and people land back on it after signing in.

**How it works.** The session key signs `vote:<poll>:<option>`. The poll realm calls `totient.Authorize`, gets the identity, and stores it in a tree of voters. A second vote from the same identity is refused, even from a new device or a new session. `VoteWithWallet` gives a linked wallet the same identity, so switching to a wallet doesn't give a second vote. Only the poll's admin can open public polls.

**Code:** [`poll/v2`](gno/r/nym-totient000/totient/poll/v2/poll.gno) · **Try it:** [/poll](https://totient-phi.vercel.app/poll)

#### Company votes

**What it does.** A company, club or team opens a vote and gives each person a private link by copy, download, QR code or WhatsApp. Each person signs in with any Google account and votes once. The page shows turnout, a countdown and the result. A vote can have 2 to 8 options, 2 to 1,024 invites, and stay open for up to 30 days.

**How it works**
1. The organiser's browser makes one Ed25519 key per invite and builds a Merkle tree of the public keys. Only the 32-byte root goes on chain, so the invite list takes the same space for 10 people as for 1,000.
2. Each link carries its private key and Merkle proof after the `#`, which browsers never send to a server.
3. To vote, the invite key signs the vote, the invite number and **the voter's identity**. The voter's session key signs the choice.
4. The realm checks the Merkle proof, both signatures, that this invite is unused and that this Google account hasn't voted.

Because the invite key signs the identity, nobody who sees a vote in flight can take the invite for themselves.

**Limits.** Votes are public. The organiser's name is text they typed, and the organiser makes every link, so they could use the spare ones. It suits polls among people who trust the organiser, not secure elections.

**Code:** [`org`](gno/r/nym-totient000/totient/org/org.gno), [`org.ts`](web/src/lib/org.ts) · **Try it:** [/org](https://totient-phi.vercel.app/org)

#### Totient Account

**What it does.** A GNOT balance that belongs to your Google identity. Receive by share link, pay another Google user or any `g1` address, see your history, and withdraw with a linked wallet.

**How it works**
- The account realm holds the coins and keeps a balance per identity.
- A payment signs the recipient and the exact amount, so the relayer can't change either.
- Before every deposit, the realm checks that it really holds the coins it has promised.
- The history page is rebuilt from chain events through a public indexer. The app accepts only events from this realm and drops anything that doesn't parse exactly.

**Limits (beta, unaudited).** 5 GNOT per identity, 2 GNOT per session and 25 GNOT in the whole realm. Pausing the key registry freezes every deposit, payment, gift and withdrawal.

**Code:** [`account/v2`](gno/r/nym-totient000/totient/account/v2/account.gno), [`history.ts`](web/src/lib/history.ts) · **Try it:** [/account](https://totient-phi.vercel.app/account)

#### Gift links

**What it does.** Turn GNOT into a link or QR code. Whoever opens it signs in with Google and the GNOT lands in their Totient Account, with no wallet needed. An unclaimed gift can be taken back.

**How it works**
1. The sender's browser makes a one-off key pair. The GNOT is locked in the contract under the public half, and the private half goes after the `#` in the link.
2. To claim, the link key signs **the identity of the person claiming**, and their session key signs the claim.
3. The contract checks both signatures and moves the GNOT. Copying a claim from the mempool is useless, because the link signature names someone else.

A link lasts 1 hour to 30 days and works once. Each sender can have 10 open gifts, and can find and cancel them from chain even if the link is lost.

**Code:** [`claim.gno`](gno/r/nym-totient000/totient/account/v2/claim.gno), [`claim.ts`](web/src/lib/claim.ts)

#### Guestbook

**What it does.** A small second app that shows Totient identities work across realms. One entry per Google account, and signing again replaces it.

**How it works.** It is a separate realm that imports `totient/v2` and calls `Authorize`, with no login code of its own. It refuses control, invisible and direction-changing characters, and cleans text before `gnoweb` shows it.

**Code:** [`guestbook/v2`](gno/r/nym-totient000/totient/guestbook/v2/guestbook.gno) · **Try it:** [/guestbook](https://totient-phi.vercel.app/guestbook)

#### Gas paid by a relayer

**What it does.** People without a wallet pay nothing. A relayer sends their transaction and pays the gas.

**How it works**
- It only forwards what you signed. It can refuse to send something, but it can't change it or sign for you, and it never holds your GNOT.
- Before it spends, it checks the request off chain, then limits by IP, by account and overall, then checks a daily gas budget and a minimum balance.
- Counters live in Redis. If Redis is down, the relayer stops instead of spending without limits.
- A lock lets one transaction go at a time, so two servers never use the same account sequence.

**Code:** [`relayer.ts`](web/src/lib/relayer.ts), [`guard.ts`](web/src/lib/guard.ts)

### Build on it

#### One import for any realm

**What it does.** A Gno developer adds Google sign-in without touching tokens, nonces or RSA.

**How it works.** Your realm calls `totient.Authorize(cross(cur), ...)` and gets back a stable 64-character identity, or the transaction aborts. See [Add it to your realm](#add-it-to-your-realm) and the [integration guide](docs/INTEGRATE.md).

#### Realm builder

**What it does.** Pick a preset, name your realm and copy working Gno code. The presets are a one-person poll, one claim per person, a linked-wallet gate and a signed message board.

**Code:** [`presets.ts`](web/src/app/build/presets.ts) · **Try it:** [/build](https://totient-phi.vercel.app/build)

#### Reusable packages

**What it does.** Any Gno project can import the two packages without using the rest of Totient.
- `p/rs256` verifies RSA-2048 signatures with SHA-256. It passes all 259 Wycheproof vectors.
- `p/jwt` parses Google ID tokens strictly: one valid encoding per token, no duplicate JSON keys, and no headers that try to bring their own key (`jku`, `jwk`, `x5u` and others).

### Check it yourself

#### Attack Lab

**What it does.** Runs 15 forged logins on chain and records the rule that stops each one: changed claims, loose padding, `alg: none`, key confusion, a token for another app, a replay on another chain and more.

**How it works.** The lab realm sends each token through the login realm's own verifier, the same checks `Login` uses. An honest token runs as a control and must pass. The lab's key is never in the key registry, so its tokens can't open a real session. The realm counts any forgery that gets through, and that count is 0.

**Code:** [`lab`](gno/r/nym-totient000/totient/lab/lab.gno) · **Try it:** [/lab](https://totient-phi.vercel.app/lab)

#### Re-check any login

**What it does.** Paste a login transaction and your own browser verifies it again.

**How it works.** The browser hashes the raw transaction bytes and compares them with the hash you typed, fetches Google's public keys **straight from Google**, then checks the signature and rules locally. Our server only passes along public bytes, and changed bytes would fail the hash check.

**Code:** [`txcheck.ts`](web/src/lib/txcheck.ts) · **Try it:** [/check](https://totient-phi.vercel.app/check)

#### Public proof

**What it does.** Look up what the chain holds about any identity or linked wallet: its wallet link, votes and guestbook entry. The page also lists what is never stored. **Try it:** [/verify](https://totient-phi.vercel.app/verify)

#### Google key registry

**What it does.** Holds Google's public keys on chain, because a contract can't download them itself.

**How it works.** A key works only after 2 of 3 attesters post the same key and a public 3-hour wait passes. During the wait any one attester can veto it. Any attester can pause all logins in an emergency, but lifting the pause takes two. Keys expire after 30 days unless renewed, a revoked key can never come back, and changes to the attesters or admin wait 48 hours in public. Today the team holds all three attester keys: see [Honest limits](#security).

**Code:** [`keys/v2`](gno/r/nym-totient000/totient/keys/v2/keys.gno) · **Try it:** [/trust](https://totient-phi.vercel.app/trust)

#### Key watch

**What it does.** Compares the keys Google publishes with the keys on chain and shows any difference in public.

**How it works.** The [/trust](https://totient-phi.vercel.app/trust) page compares them live, at most once a minute. A separate [GitHub job](.github/workflows/keeper.yml) checks every 6 hours and fails if a key is missing or close to expiring. It holds no keys and can't change anything.

## Add it to your realm

Your realm never handles JWTs, nonces or RSA keys. It gets one stable 64-character `identity`. The full guide is in [docs/INTEGRATE.md](docs/INTEGRATE.md), and [`guestbook/v2`](gno/r/nym-totient000/totient/guestbook/v2/guestbook.gno) is a 60-line example.

```go
package myrealm

import totient "gno.land/r/nym-totient000/totient/v2"

// Walletless user: browser session key, relayer pays gas.
func Act(cur realm, payload, sessionPubHex string, seq int64, sigHex string) string {
	return totient.Authorize(cross(cur), sessionPubHex, "myrealm:"+payload, seq, sigHex)
}

// User calling from a linked wallet (Adena or gnokey).
func ActWithWallet(cur realm, payload string) string {
	id, ok := totient.IdentityOf(cur.Previous().Address())
	if !ok {
		panic("myrealm: wallet is not linked to a Google identity")
	}
	return id
}
```

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (WebCrypto Ed25519)
    participant G as Google OAuth (openid only)
    participant R as Untrusted Gas Relayer
    participant K as keys/v2 Realm (2-of-3)
    participant T as totient/v2 Login Realm
    participant A as Target Realm (poll / guestbook / yours)

    B->>B: Generate non-extractable Ed25519 session key (IndexedDB)
    B->>G: Redirect with nonce = H(chain, totient/v2, sessionPub, expiry)
    G-->>B: Return RS256 ID token carrying signed nonce
    B->>R: POST /api/login (token, sessionPub, expiry)
    R->>T: MsgCall Login(token, sessionPub, expiry)
    T->>K: Lookup(header.kid) — Rule 5 (must be active & unpaused)
    K-->>T: 2048-bit RSA modulus n
    T->>T: Check Rules 1–4 & 6–17 (canonical b64, strict JSON, RS256 modexp, claims, nonce, replay)
    T-->>B: Session opened (sessionPub -> Identity, seq = 0) + chain.Emit("Login")

    B->>B: Sign ActionMessage(chain, totient/v2, targetRealm, action, seq=0)
    B->>R: POST action + (sessionPub, seq=0, ed25519Sig)
    R->>A: MsgCall Vote / Sign(...)
    A->>T: totient.Authorize(cross(cur), sessionPub, action, 0, sig)
    T->>T: Rule 18: check live session, callerRealm == cur.Previous().PkgPath(), seq, Ed25519 sig
    T-->>A: Verified 32-byte hex Google Identity (seq -> 1)
```

<details>
<summary><strong>The 20 rules checked on chain</strong></summary>

Every rule fails with its own named error and has its own test. 25 of 25 mutation checks confirm that deleting any check breaks a test.

| # | Rule | Enforced In |
| ---: | :--- | :--- |
| **1** | Token at most 2048 bytes, split into exactly three `.` segments | `jwt.Parse` |
| **2** | Canonical unpadded base64url only (zero unused trailing bits: one valid encoding per byte string) | `jwt` (`b64.gno`) |
| **3** | Header: `alg` is `"RS256"`, `kid` is a non-empty string (≤128B), `typ` is `"JWT"` if present; forbids `jku`, `jwk`, `x5u`, `x5c`, `x5t`, `x5t#S256`, `crit`, `zip`, `enc` | `jwt.Parse` |
| **4** | Strict RFC 8259 JSON: no duplicate keys, max depth 4, valid UTF-8, no lone surrogates, no trailing bytes | `jwt` (`json.gno`) |
| **5** | `kid` must name a currently active, unpaused key in the on-chain registry | `keys.Lookup` |
| **6** | RSA modulus is exactly 2048 bits (top bit set) and odd; exponent fixed at `65537` | `rs256.CheckModulus` |
| **7** | Signature is exactly 256 bytes | `rs256.Verify` |
| **8** | Signature as a big-endian integer is strictly less than the modulus (`sig < n`) | `rs256.Verify` |
| **9** | `sig^65537 mod n` equals the full expected 256-byte EMSA-PKCS1-v1_5 SHA-256 block in constant time (padding is never parsed) | `rs256.Verify` |
| **10** | Issuer (`iss`) is `"https://accounts.google.com"` or `"accounts.google.com"` | `jwt.CheckClaims` |
| **11** | Audience (`aud`) and authorized party (`azp`, if present) match Totient's Google OAuth Client ID | `jwt.CheckClaims` |
| **12** | `exp` and `iat` are non-negative integers; not expired, not issued >60s in the future, lifetime ≤3600s, and `nbf` (if present in `v2`) has passed | `jwt.CheckClaims`, `totient/v2` |
| **13** | Subject (`sub`) is a string of 1 to 255 bytes | `jwt.CheckClaims` |
| **14** | `nonce` equals `base64url(SHA256(field("totient/v1/nonce") \| field(chainID) \| field(realm) \| field(sessionPub) \| field(u64be(sessionExpiry))))` | `jwt.CheckClaims` |
| **15** | Session ends in the future, within at most 1 hour (`MaxSession`), and never after the token's `exp` | `totient.Login` |
| **16** | Each token logs in at most once (used nonces are stored until token expiry) | `totient.Login` |
| **17** | `Identity = hex(SHA256(field("totient/v1/id") \| field(issuer) \| field(clientID) \| field(sub)))` | `jwt.Identity` |
| **18** | Actions require a live session, exact `NextSeq`, and valid Ed25519 signature over `(tag, chainID, loginRealm, cur.Previous().PkgPath(), action, seq)` | `totient.Authorize` |
| **19** | A key is usable only with threshold current-attester approvals, after its 3 h public delay, and while not paused, vetoed, permanently revoked, or expired | `keys/v2` |
| **20** | Attester-set (1–9 distinct addresses) and admin changes require admin proposal, 48 h `GovDelay` (`v2`), and two-step admin acceptance | `keys/v2` |

</details>

## Security

Totient went through a 17-finding security review, and the `v2` realms fix all of it. See [SECURITY.md](SECURITY.md).

<details>
<summary><strong>Threat model</strong></summary>

| Attacker | What They Try | Why It Fails |
| :--- | :--- | :--- |
| **Token Forger** | Craft a JWT without Google's private key: Bleichenbacher padding garbage, `alg: none`, `jwk` header injection, `sig >= n`, duplicate JSON claims, non-canonical base64url | Stopped by **Rules 1–9**. All 15 forgery vectors are deployed in [`totient/lab`](gno/r/nym-totient000/totient/lab/lab.gno) and verifiable on chain. |
| **Token Thief** | Replay a captured Google ID token | `nonce` binds the token to the victim's non-extractable browser session key (**Rule 14**), and each nonce works once (**Rule 16**). |
| **Mempool Front-Runner** | Copy a pending `Login` transaction | Can only open the session for the victim's `sessionPub`, whose private half never left the victim's browser IndexedDB. |
| **Malicious Relayer** | Alter a vote/message or spend a user's signature in another realm | `ActionMessage` binds the exact `action`, `seq`, and `cur.Previous().PkgPath()` (**Rule 18**). A relayer can withhold service, never forge or redirect. |
| **Cross-Chain / Cross-Realm Replay** | Reuse a token or action signature on another chain, login realm, or importing realm | `chainID`, `loginRealm`, and `callerRealm` are length-prefixed inside every hashed/signed payload (**Rules 14 & 18**). |
| **Session-Key Thief (XSS)** | Exfiltrate the session key or permanently hijack the victim's wallet link | Key is **non-extractable WebCrypto** in IndexedDB, expires in ≤1 h, and in `totient/v2` cannot call `LinkWallet` (which requires a fresh Google OAuth token naming the wallet + the wallet's own signature). |
| **Rogue Attester / Compromised Admin** | Slip in a fake Google key or swap attesters silently | `keys/v2` requires **2 of 3** attesters (team-held during the hackathon), a public delay (**24 h** on `onyx-1`, **3 h** in the mainnet build) with single-attester `Veto` and emergency `Pause`, and a **48 h** public notice on governance changes that threshold attesters can `CancelGovernance`. Known gap: scheduling another admin change clears the cancel votes cast so far, so a stolen admin key could outlast them. The admin key must stay offline until the next registry version fixes this. |
| **Attack Lab Misuse** | Submit an Attack Lab control token to `Login` | The lab's RSA key is never registered in `keys` / `keys/v2`, so `Login` rejects it at **Rule 5**. |

</details>

**Honest limits**
- **One attested step.** GnoVM can't fetch Google's keys, so 2 of 3 attesters post them behind a public delay. Everything after that is checked on chain. Today the team holds all three attester keys, so acting together they could approve a fake key and, after the delay, sign in as any user. Outside attesters, then validator-agreed keys, are the fix.
- **Google is trusted too.** Google can sign a token for any account. If a Google account is suspended, its Totient Account can only be emptied through a linked wallet.
- **Keys need upkeep.** When Google rotates its keys, a new key works only after 2 attesters approve it and the delay passes. A session opened before a key is revoked keeps working until it expires (at most 1 hour).
- **Pseudonymous, not anonymous.** No email or name goes on chain, but Google's per-account `sub` appears in the login transaction. Hiding it needs a ZK proof: see [Roadmap: hiding the Google ID](#roadmap-hiding-the-google-id).
- **Not proof of personhood.** One Google account is one identity. That raises the cost of sybils without promising one human.
- **Beta money features.** Totient Account and gift links are unaudited, so keep amounts small.

## Roadmap: hiding the Google ID

Today Totient is pseudonymous. No email, name or photo reaches the chain, but Google's per-account `sub` is inside the token in the public `Login` transaction. The next step is to keep `sub` off chain entirely.

**The plan**
- **Prove instead of reveal.** The browser (or a prover it chooses) makes a zero-knowledge proof that it holds a Google token with a valid RS256 signature, the right audience, and a nonce bound to the session key. The token itself never goes on chain.
- **A salted identity.** The realm sees only `Identity = H(issuer, clientID, sub, salt)`. Without the salt, nobody can link that identity to a Google account.
- **Verified in Gno.** A Groth16 verifier in a new login realm checks the proof, then opens the same kind of session as today. Importing realms keep calling `Authorize` and don't change.

**Open problems, stated plainly**
- **Curve choice.** Cheap Groth16 verification needs pairing support in GnoVM. Gno is adding pairing operations for proof verifiers ([#6636](https://github.com/gnolang/gno/issues/6636)) and tracking its wider cryptography plans ([#6572](https://github.com/gnolang/gno/issues/6572)). We will build on whichever curve mainnet supports.
- **Salt custody.** A lost salt means a lost identity, and a salt service means trusting it. We want a design that keeps "no seed phrase" true, for example a salt derived inside a threshold service or recoverable through the linked wallet.
- **Circuit and setup.** An RS256 + SHA-256 + JWT circuit is about a million constraints. It needs a multi-party setup, a prover that works on phones, and an outside audit before any real GNOT depends on it.
- **The past stays public.** Logins made before the switch keep their `sub` on chain. Users who care can start a fresh identity.

We are not shipping a rushed version: a bug in a proof system would let anyone act as any user. This work starts after the hackathon, once Gno settles the curve question.

**Built on the same proof**
- **Anonymous organisation posts.** Once the token stays off chain, the same proof can show only "this person has a Google account at `example.com`" and nothing else. Members could post or vote as "someone at example.com" without revealing who, with a per-poll nullifier so each account still gets one vote. The idea follows zkLogin (Baldimtsi et al., 2024) and zk-creds (Rosenberg et al., 2023).
- **Freeze with Google.** If a device is stolen, one fresh Google sign-in ends every session of that identity and freezes its account until the owner signs in again. This needs a new login realm version, so it ships with the next upgrade rather than as a patch to the live contracts.

## Deployments

### Mainnet (`gnoland-1`)

The web app runs on mainnet. Google keys use a 3-hour public delay.

**Ran for real on mainnet**
- Google sign-ins accepted by the [login realm](https://gno.land/r/nym-totient000/totient/v2), which shows the live count
- A vote from a Google user with no wallet: [transaction](https://gnoscan.io/transactions/details?txhash=9fEw1LyP%2F%2FYShfJXHkC3yLzYXCZDW3bURVUdESXMHZo%3D)
- A guestbook entry: [transaction](https://gnoscan.io/transactions/details?txhash=ApilpeI5kE6%2BUjA0XgrSdRCrD4x0zHr8hsK0Oi0ZgQo%3D)
- A gift link made by one Google account and claimed by another: [created](https://gnoscan.io/transactions/details?txhash=UBiY0DuFIlGY%2Be7zuGU3%2FsnrQbbF0umQ8AGJZKo8t%2F0%3D), [claimed](https://gnoscan.io/transactions/details?txhash=cw3k3hDAgJrf0%2F%2FEj2UrOOuP40PcydzIRuTww22DyNg%3D)
- All 15 Attack Lab forgeries refused, 0 accepted: [results on chain](https://gno.land/r/nym-totient000/totient/lab)

| What | Path |
| :--- | :--- |
| Front page | [`gno.land/r/nym-totient000/totient`](https://gno.land/r/nym-totient000/totient) |
| RS256 verifier | [`gno.land/p/nym-totient000/rs256`](https://gno.land/p/nym-totient000/rs256) |
| Token parser | [`gno.land/p/nym-totient000/jwt`](https://gno.land/p/nym-totient000/jwt) |
| Login realm | [`gno.land/r/nym-totient000/totient/v2`](https://gno.land/r/nym-totient000/totient/v2) |
| 2-of-3 key registry | [`gno.land/r/nym-totient000/totient/keys/v2`](https://gno.land/r/nym-totient000/totient/keys/v2) |
| Account and gift links | [`gno.land/r/nym-totient000/totient/account/v2`](https://gno.land/r/nym-totient000/totient/account/v2) |
| Poll | [`gno.land/r/nym-totient000/totient/poll/v2`](https://gno.land/r/nym-totient000/totient/poll/v2) |
| Guestbook | [`gno.land/r/nym-totient000/totient/guestbook/v2`](https://gno.land/r/nym-totient000/totient/guestbook/v2) |
| Company votes | [`gno.land/r/nym-totient000/totient/org`](https://gno.land/r/nym-totient000/totient/org) |
| Attack Lab | [`gno.land/r/nym-totient000/totient/lab`](https://gno.land/r/nym-totient000/totient/lab) |

### Testnet (`onyx-1`)

Deployed code is immutable, so hardened versions ship at new paths and older ones stay live.

<details>
<summary><strong>All packages and realms</strong></summary>

| Generation | Package / Realm | Block | Deploy Gas | Inspect on `gnoweb` |
| :--- | :--- | ---: | ---: | :--- |
| **Core** | `gno.land/p/nym-totient000/rs256` | `1,733,620` | `11,854,675` | [View package ↗](https://onyx.testnets.gno.land/p/nym-totient000/rs256) |
| **Core** | `gno.land/p/nym-totient000/jwt` | `1,735,963` | `28,622,370` | [View package ↗](https://onyx.testnets.gno.land/p/nym-totient000/jwt) |
| **Core** | `gno.land/r/nym-totient000/totient/probe` | `1,733,632` | — | [View realm ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/probe) |
| **Core** | `gno.land/r/nym-totient000/totient/lab` | `1,737,596` | `32,437,938` | [View Attack Lab ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/lab) |
| **v2 (Active)** | `gno.land/r/nym-totient000/totient/keys/v2` | `1,763,396` | `34,363,916` | [View 2-of-3 Registry ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/keys/v2) |
| **v2 (Active)** | `gno.land/r/nym-totient000/totient/v2` | `1,764,108` | `27,988,897` | [View Login Realm v2 ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/v2) |
| **v2 (Active)** | `gno.land/r/nym-totient000/totient/poll/v2` | `1,764,146` | `15,079,296` | [View Poll v2 ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/poll/v2) |
| **v2 (Active)** | `gno.land/r/nym-totient000/totient/guestbook/v2` | `1,764,159` | `13,542,193` | [View Guestbook v2 ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/guestbook/v2) |
| **v1** | `gno.land/r/nym-totient000/totient/keys` | `1,735,977` | `20,846,274` | [View Registry v1 ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/keys) |
| **v1** | `gno.land/r/nym-totient000/totient/v1` | `1,737,503` | `20,307,712` | [View Login Realm v1 ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/v1) |
| **v1** | `gno.land/r/nym-totient000/totient/poll` | `1,737,551` | `13,147,114` | [View Poll v1 ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/poll) |
| **v1** | `gno.land/r/nym-totient000/totient/guestbook` | `1,737,610` | `9,951,188` | [View Guestbook v1 ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/guestbook) |
| **Account** | `gno.land/r/nym-totient000/totient/account/v2` | `1,896,943` | — | [View Account ↗](https://onyx.testnets.gno.land/r/nym-totient000/totient/account/v2) |

</details>

<details>
<summary><strong>Measured gas</strong></summary>

| Operation on `onyx-1` | Block | Measured `onyx-1` Gas | Local Node Estimate |
| :--- | ---: | ---: | ---: |
| `ProbeRS256`: verify a real 2048-bit RS256 signature | `1,733,645` | **5,105,715** | `5,105,746` |
| `ProbeTampered`: 1 byte altered, rejected | `1,733,648` | **4,409,820** | `4,409,882` |
| `poll.Vote` from a live Google sign-in | `1,762,995` | **10,016,633** | `10,016,598` |
| `keys/v2.ProposeKey`: 1st approval / 2nd approval (threshold) | `1,763,577` / `1,763,594` | **11,860,838** / **14,378,695** | — |

| Transaction | `v1` Realms | `v2` Hardened Realms |
| :--- | ---: | :--- |
| **`Login`** (parse, RS256 `modexp`, claims, nonce, replay, session) | `22,377,847` | `24,308,233` *(adds `chain.Emit`, expiry index & auto-pruning)* |
| **`poll.Vote`** (Ed25519 session signature via `Authorize`) | `10,016,598` | `10,292,887` |
| **`guestbook.Sign`** (reference importer via `Authorize`) | `9,077,500` | `10,232,292` |
| **Link a wallet** | `8,278,212` (`LinkAddress`, session sig) | `25,364,988` (`LinkWallet`, full fresh RS256 check) |
| **`Logout`** (end session early on chain) | — | `9,527,705` |
| **`lab.TryAttack`** (1 attack vector evaluated & recorded) | `19.7M – 22.6M` | — |

</details>

## Development

`./scripts/local-demo.sh` runs a local `gnodev` node with every realm and serves the app at `http://localhost:3000`. It needs `gnodev` from `gno v1.8.1-rc.1`, and `http://localhost:3000/app` in your OAuth client's redirect URIs.

<details>
<summary><strong>Run every test suite</strong></summary>

You need the `gno` CLI from `gno v1.8.1-rc.1`, Go 1.25+, Python 3 with `cryptography`, and Node 22+.

```bash
# 1. Gno unit tests across every stateless package, v1 realm, and hardened v2 realm
for d in gno/p/nym-totient000/* gno/r/nym-totient000/totient/* gno/r/nym-totient000/totient/*/v2; do
  (cd "$d" && gno test .)
done

# 2. Differential fuzzing of Totient's strict base64url & JSON parsers against Go's stdlib
FUZZTIME=5m tools/fuzz/run.sh

# 3. Live keeper check: confirm all current Google RS256 keys are active in keys/v2 on onyx-1
cd web && node scripts/keeper.mjs && cd ..

# 4. Full chain integration flow on a real in-memory gno.land node (deploy, login, replay refusal, vote, lab, guestbook)
python3 tools/run_flow_integration.py ~/src/gno

# 5. Web app: TypeScript, ESLint, Prettier, and Vitest unit tests (pinned to Gno byte vectors)
cd web && npm ci && npm run check && cd ..

# 6. Full browser-to-chain E2E (gnodev + Next.js production build + relayer against a local RSA key)
./scripts/web-e2e.sh                 # v1 realms
E2E_VERSION=v2 ./scripts/web-e2e.sh  # v2 hardened realms
```

Test fixtures are generated by scripts in `tools/` and never edited by hand.

</details>

<details>
<summary><strong>Repository layout</strong></summary>

| Path | Contents |
| :--- | :--- |
| [`gno/p/nym-totient000/`](gno/p/nym-totient000/) | Stateless pure-Gno packages: **`rs256`** (encode-then-compare RSA-2048 verifier) and **`jwt`** (canonical base64url + strict RFC 8259 JSON + claim/nonce/identity engine) |
| [`gno/r/nym-totient000/totient/`](gno/r/nym-totient000/totient/) | On-chain realms: **`keys`** & **`keys/v2`**, **`v1`** & **`v2`** login realms, **`poll`** & **`poll/v2`**, **`guestbook`** & **`guestbook/v2`**, **`account`** & **`account/v2`** (Totient Account and gift links), **`org`** (company votes), **`lab`** (Attack Lab), and **`probe`** (gas benchmark) |
| [`web/`](web/) | Next.js 16 web application, WebCrypto IndexedDB session manager, Upstash-guarded gas relayer API, and `scripts/keeper.mjs` ([web/README.md](web/README.md)) |
| [`docs/`](docs/) | [Realm Integration Guide (`INTEGRATE.md`)](docs/INTEGRATE.md), [Deployment Guide (`DEPLOY.md`)](docs/DEPLOY.md), and live app screenshots |
| [`SECURITY.md`](SECURITY.md) | Full 17-finding security audit, threat analysis, `v2` architectural fixes, and mutation/fuzzing verification summary |
| [`scripts/`](scripts/) | Idempotent `onyx-1` deploy scripts (`deploy-core.sh`, `deploy-app.sh`, `deploy-keys-v2.sh`, `deploy-v2.sh`, `deploy-account.sh`, `deploy-mainnet.sh`), `day1-probe.sh`, `local-demo.sh`, and `web-e2e.sh` |
| [`tools/`](tools/) | Cryptographic fixture generators, Go differential fuzzer (`tools/fuzz/`), real-node integration runner, and `jwkshex` Google JWKS fetcher |
| [`testdata/`](testdata/) | Wycheproof RSA-2048 SHA-256 test vectors and pinned Google JWKS snapshots |
| [`logo/`](logo/) | Official Totient 2D vector logos, light/dark variants, transparent glyph, and adaptive README banners |

</details>

<p align="center"><sub>Unaudited hackathon software, not affiliated with Google.</sub></p>

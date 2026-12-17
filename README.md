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
  <a href="https://youtu.be/ki_N0AQHWrE"><strong>Demo video (3 min)</strong></a> ·
  <a href="docs/INTEGRATE.md">Integrate</a> ·
  <a href="#feature-guide-what-each-feature-does-and-how-it-works">Feature guide</a> ·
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

Most people leave a web3 app at the "install a wallet, write down 12 words" step. Totient removes that step. A user signs in with the Google account they already have, and a Gno realm verifies the sign-in itself: no identity oracle, no company server holding your keys, and no email or name on chain. When the user is ready for a wallet, they link it to the same identity and keep everything they did before.

With that one sign-in, people can already do real things on chain: vote in polls and company votes (one vote per Google account), hold GNOT in a **Totient Account** owned by their Google identity, pay other Google users or any `g1` address, and send or receive GNOT through **gift links**, all without a wallet or gas. The account is an unaudited beta, capped at 5 GNOT per person. Any other Gno realm can use the same sign-in with one import.

| | |
| :--- | :--- |
| **What the user needs** | A Google account (`openid` scope only) |
| **RS256 verify on chain** | 5,105,715 gas, 0.17% of a block |
| **Sign-in** | 24.3M gas, once per hour-long session |
| **Each action after that** | About 10M gas, signed by a browser session key |
| **Rules checked on chain** | 20, each with its own error and test |
| **What you can do with it** | Polls, company votes, a Totient Account, payments, gift links, a guestbook, wallet link |

## Features

A short list. The [feature guide](#feature-guide-what-each-feature-does-and-how-it-works) below explains each one and how it works.


**Identity**
- **Google sign-in verified on chain** (`p/rs256`). RSA-2048 checked in GnoVM with native `crypto/modexp`, using encode-then-compare so padding forgeries can't work. Passes all 259 Wycheproof vectors.
- **Strict JWT parser** (`p/jwt`). One valid encoding per token, strict JSON, and refused key-injection headers (`jku`, `jwk`, `x5u` and others).
- **Private by default.** Only the `openid` scope is requested. Realms see a hashed identity, never an email, name or photo.
- **Optional wallet link.** Link Adena or `gnokey` to your identity. It needs both a wallet signature and a fresh Google sign-in, lasts 90 days, and can be unlinked.

**Sessions and actions**
- **Non-extractable session keys.** A WebCrypto Ed25519 key lives in the browser. Pages can ask it to sign, but nobody can copy it out.
- **Tokens bound to their session.** The Google nonce names the chain, the realm and the session key, so a stolen token is useless anywhere else and works only once.
- **Signatures bound to the calling realm.** Each action signs the chain, the action, a sequence number and the calling realm, read from the call frame. It can't be replayed or spent in another realm.
- **My Session page.** Your live session, your on-chain record and "Try to break it" in one place, one click away in the navbar.
- **Session lifecycle.** Log out on chain. Expired sessions are pruned automatically, and anyone can call `Prune` to reclaim storage deposits.

**Money**
- **Totient Account** (beta). A GNOT balance owned by a Google identity. Receive by share link, pay another Google user or any `g1` address, and withdraw with a linked wallet. The amount and recipient are signed, so the relayer can't change them. Capped at 5 GNOT per identity, 2 GNOT per session and 25 GNOT in total.
- **Gift links** (beta). Turn GNOT into a link or QR code. Whoever opens it signs in with Google and the GNOT lands in their account. The link key never leaves the URL fragment, and claims are bound to the claimer, so nobody can front-run them. Senders can take gifts back, and links expire after 1 hour to 30 days.

**Infrastructure**
- **2-of-3 key registry** (`keys/v2`). Google's keys go on chain only with two attester approvals, after a public delay with veto, and with a 48 h timelock on governance and an emergency pause. A keeper job compares them with Google every 6 hours.
- **A relayer that can't cheat.** It pays gas for walletless users but holds no funds. It checks every request before spending, and it has rate limits, a daily budget and a balance floor. It fails closed.
- **Attack Lab.** 15 forged tokens run on chain against the real verifier, and none pass. Signed-in users can also try to replay their own token and signatures.
- **Reference apps.** A poll (one vote per Google account) and a guestbook, with sanitized `gnoweb` pages and refused disguising characters.
- **Wallet voting** (mainnet). Polls also accept a vote straight from a linked wallet. The testnet poll is the older version and doesn't have this.
- **Company votes.** Open a vote for a company, club or team and hand out one private link per person, by copy, download, QR code or WhatsApp. Pick 2 to 8 options and a closing date and time up to 30 days ahead. Each person signs in with any Google account and votes once, and the page shows turnout, a countdown and the result when it closes. The contract stores one hash for up to 1,024 invites and refuses everyone else. Votes are public, the organiser's name is text they typed, and the organiser, who makes every link, could vote with unused ones. It suits polls among people who trust the organiser, not secure elections.
- **Poll links and QR codes.** Share any poll by link or QR code. Whoever opens it comes back to the poll after signing in.

**Check it yourself**
- **`/check`** re-verifies any login transaction in your browser with Google's keys.
- **`/verify`** shows a public proof for any identity or linked wallet.
- **Key watcher** compares Google's keys with the registry every minute.
- **`/build`** gives you starter realm code that imports Totient, checked with `gno lint`.

## Feature guide: what each feature does and how it works

This section explains each feature in plain words, then how it works on chain, with the code that does it. Every feature below is live on mainnet.

| Feature | Try it | Main code |
| :--- | :--- | :--- |
| [1. Google sign-in checked on chain](#1-google-sign-in-checked-on-chain) | [/app](https://totient-phi.vercel.app/app) | [`p/rs256`](gno/p/nym-totient000/rs256/rs256.gno), [`p/jwt`](gno/p/nym-totient000/jwt/jwt.gno), [`v2.Login`](gno/r/nym-totient000/totient/v2/v2.gno) |
| [2. Session keys and signed actions](#2-session-keys-and-signed-actions) | any action after sign-in | [`v2.Authorize`](gno/r/nym-totient000/totient/v2/v2.gno), [`web/src/lib/session.ts`](web/src/lib/session.ts) |
| [3. The gas relayer](#3-the-gas-relayer) | used by every walletless action | [`web/src/lib/relayer.ts`](web/src/lib/relayer.ts), [`web/src/lib/guard.ts`](web/src/lib/guard.ts) |
| [4. Polls: one Google account, one vote](#4-polls-one-google-account-one-vote) | [/poll](https://totient-phi.vercel.app/poll) | [`poll/v2`](gno/r/nym-totient000/totient/poll/v2/poll.gno) |
| [5. Company votes with invite links](#5-company-votes-with-invite-links) | [/org](https://totient-phi.vercel.app/org) | [`org`](gno/r/nym-totient000/totient/org/org.gno) |
| [6. Totient Account](#6-totient-account) | [/account](https://totient-phi.vercel.app/account) | [`account/v2`](gno/r/nym-totient000/totient/account/v2/account.gno) |
| [7. Gift links](#7-gift-links) | [/account](https://totient-phi.vercel.app/account) | [`account/v2/claim.gno`](gno/r/nym-totient000/totient/account/v2/claim.gno) |
| [8. Account history](#8-account-history) | [/account](https://totient-phi.vercel.app/account) | [`web/src/lib/history.ts`](web/src/lib/history.ts) |
| [9. Wallet link](#9-wallet-link) | [/app](https://totient-phi.vercel.app/app) | [`v2.LinkWallet`](gno/r/nym-totient000/totient/v2/v2.gno) |
| [10. Guestbook: a second app built on Totient](#10-guestbook-a-second-app-built-on-totient) | [/guestbook](https://totient-phi.vercel.app/guestbook) | [`guestbook/v2`](gno/r/nym-totient000/totient/guestbook/v2/guestbook.gno) |
| [11. The 2-of-3 key registry](#11-the-2-of-3-key-registry) | [registry page](https://gno.land/r/nym-totient000/totient/keys/v2) | [`keys/v2`](gno/r/nym-totient000/totient/keys/v2/keys.gno) |
| [12. Attack Lab](#12-attack-lab) | [/lab](https://totient-phi.vercel.app/lab) | [`lab`](gno/r/nym-totient000/totient/lab/attacks.gno) |
| [13. Check a login yourself](#13-check-a-login-yourself) | [/check](https://totient-phi.vercel.app/check) | [`web/src/lib/txcheck.ts`](web/src/lib/txcheck.ts) |
| [14. Key watcher and public proof](#14-key-watcher-and-public-proof) | [/trust](https://totient-phi.vercel.app/trust), [/verify](https://totient-phi.vercel.app/verify) | [`web/src/app/api/keywatch/route.ts`](web/src/app/api/keywatch/route.ts) |
| [15. Realm Builder](#15-realm-builder) | [/build](https://totient-phi.vercel.app/build) | [`docs/INTEGRATE.md`](docs/INTEGRATE.md) |

### 1. Google sign-in checked on chain

**What it does.** You press "Sign in with Google", pick an account, and you are signed in to Gno.land. No wallet, no seed phrase. Only the `openid` scope is asked for, so Totient never sees your email, name or photo.

**How it works.**
- Google returns an ID token (a JWT) signed with RS256, that is RSA-2048 with SHA-256. The relayer passes it unchanged to `Login` in the login realm `totient/v2`.
- `p/jwt` parses the token strictly. Base64url must be in its single canonical form, JSON must be strict (no duplicate keys, depth at most 4, valid UTF-8), and dangerous headers such as `jku`, `jwk` and `x5u` are refused. This removes the "two parsers read the same token differently" class of bugs.
- The realm looks up Google's public key for the token's `kid` in the on-chain registry `keys/v2`.
- `p/rs256` verifies the signature with GnoVM's native `crypto/modexp`: it computes `sig^65537 mod n` and compares the result, in constant time, with the full 256-byte block it expects. It never parses the padding, which blocks the Bleichenbacher-style forgeries that padding parsers allow. This costs 5.11M gas, 0.17% of a block, and passes all 259 Wycheproof RSA test vectors.
- The claims are checked next: issuer is Google, audience is Totient's client ID, the times are valid, and the `nonce` is `SHA-256(chain, login realm, session public key, session expiry)`. The nonce is what ties this one Google login to one browser key on one chain.
- The nonce is stored as used, so the same token can never sign in twice. A session is opened for at most 1 hour.
- Your identity is `SHA-256(issuer, client ID, Google sub)`: a stable 64-character ID that is the same every time you sign in and reveals no personal data.

All 20 checks are listed under "The 20 rules checked on chain" in [How it works](#how-it-works). Each one has its own error and its own test.

### 2. Session keys and signed actions

**What it does.** After you sign in once, every vote, payment or message is signed silently in the background for up to an hour.

**How it works.**
- Before sign-in, the browser makes an Ed25519 key with WebCrypto, marked non-extractable and stored in IndexedDB. Page scripts can ask it to sign, but nobody can copy the private key out, not even our own code. A browser without WebCrypto Ed25519 falls back to a key kept in that tab, and the page says so.
- Each action is signed over `ActionMessage(chain, login realm, calling realm, action, sequence number)`.
- The app's realm calls `totient.Authorize(...)`. The login realm reads the calling realm from the call frame (`cur.Previous().PkgPath()`), so a signature made for the poll can't be used in the guestbook or in any other realm. The sequence number must be exactly the next one, so each signature works once.
- `Authorize` returns the Google identity, and that is all an app ever needs.
- `Logout` ends a session on chain. Expired sessions and old nonces are removed by `Prune`, which anyone can call. The freed storage deposit goes to whoever calls it.

### 3. The gas relayer

**What it does.** Pays the gas so that people with no GNOT can still use apps.

**How it works.**
- A Next.js API route signs a `MsgCall` with the relayer's key and sends it. The key exists only as a server secret.
- The relayer can't cheat: everything it submits is already signed by the user's session key, and the realm checks that signature. It can refuse to send something, but it can't change or forge it.
- Before paying for anything, the server runs the same checks the realm will run (off-chain precheck), so bad requests cost nothing.
- Spending is limited by a same-origin check, per-IP, per-identity and global rate limits, a daily gas budget and a balance floor. The counters live in Redis, so they hold across serverless restarts. If Redis fails, the relayer refuses to pay ("fails closed").
- When its balance gets low, the relayer calls `Prune` to get storage deposits back from expired sessions.

### 4. Polls: one Google account, one vote

**What it does.** Vote in a public poll and share it with anyone by link or QR code. Public polls are opened by the poll realm's admin; anyone can open their own vote with [company votes](#5-company-votes-with-invite-links). Each Google account votes once, so making more wallets doesn't give anyone more votes.

**How it works.**
- `poll/v2.Vote` calls `totient.Authorize` with the action `vote:<poll>:<option>` and records the vote under the identity it returns. A second vote from the same identity is refused.
- `VoteWithWallet` lets a linked wallet vote for the same identity. The realm looks it up with `totient.IdentityOf`, so voting through the wallet and through Google still counts once.
- Each vote emits a `Voted` event, and results are public on the realm's page.
- Poll links carry a "return to" path, so people who open a poll link come back to that poll after signing in.

### 5. Company votes with invite links

**What it does.** A company, club or team opens a private vote and sends one invite link to each person, by copy, download, QR code or WhatsApp. Each person signs in with any Google account and votes once. The form has a calendar and time picker, quick 1/7/30-day durations, 2 to 8 options with one box each, an optional domain label, and a live preview. The vote page shows turnout, a countdown and the winner once it closes.

**How it works.**
- When the organiser creates a vote, their browser makes one Ed25519 key pair per invite. It builds a Merkle tree over the public keys, with leaves `SHA-256(0x00 ‖ key)` and nodes `SHA-256(0x01 ‖ left ‖ right)`. Only the 32-byte root goes on chain, so a vote for 1,024 people costs about the same as a vote for 10.
- Each invite link carries its private key and Merkle proof in the URL `#fragment`. Browsers never send the fragment to any server.
- To vote, the browser sends the invite's public key and Merkle proof, the vote signed by the session key, and an invite signature over `InviteMessage(chain, realm, vote, invite number, identity)`.
- `org.Vote` checks that the proof leads to the root, that the invite and the Google identity have not voted yet, and that the invite key signed for this exact identity. Because of that last check, someone who sees a vote in the mempool can't take the invite for themselves.
- Honest limits: votes are public, the organiser's name and domain label are text they typed, and the organiser, who makes all the links, could use unused ones. It suits team polls, not secret elections.

### 6. Totient Account

**What it does.** Hold GNOT with your Google identity instead of a seed phrase. Receive GNOT through a share link, pay another Google user or any `g1` address, and withdraw to a linked wallet.

**How it works.**
- Balances are kept inside the `account/v2` realm, in an AVL tree from identity to ugnot.
- `Deposit` takes GNOT sent by a wallet and credits it to an identity.
- `Send` (to a `g1` address) and `Transfer` (to another identity) need a session signature over `account:send:<to>:<amount>` or `account:pay:<identity>:<amount>`, so the relayer can't change who gets paid or how much.
- `WithdrawWithWallet` works only from the wallet linked to that identity.
- During the beta, each identity can hold at most 5 GNOT, each session can spend at most 2 GNOT, and the whole realm can hold at most 25 GNOT. Before each deposit, the realm also checks that its real bank balance covers what it owes.

### 7. Gift links

**What it does.** Turn GNOT into a link or QR code and send it to anyone, even someone with no crypto at all. They sign in with Google and the GNOT lands in their Totient Account. You can take back an unclaimed gift, and links last from 1 hour to 30 days.

**How it works.**
- The sender's browser makes a one-off Ed25519 "link key" and puts its private half in the link's `#fragment`. The GNOT is locked on chain under the public half, funded from a wallet (`CreateClaim`) or from the sender's Totient Account (`GiftFromAccount`).
- To claim it, the receiver signs in, and the browser makes two signatures: the session key signs `account:claim:<link>`, and the link key signs `ClaimMessage(chain, realm, link, identity)`.
- Because the link key signs the receiver's identity, nobody watching the mempool can redirect the gift to themselves. That is the weakness of a plain password link, and this closes it.
- A used link can never be reused. Each sender can have at most 10 open gifts, and can list and cancel them on chain even if the link is lost.

### 8. Account history

**What it does.** Shows every deposit, payment, withdrawal and gift for your account in one list.

**How it works.** The account realm emits an event for every money movement (`AccountDeposit`, `ClaimClaimed` and so on). The web app reads them from a public indexer and rebuilds the list. It trusts nothing: an event must come from the account realm's exact path and parse exactly, or it is left out.

### 9. Wallet link

**What it does.** When you are ready for a real wallet, link Adena or `gnokey` to your Google identity and keep everything you did before. A linked wallet can vote, sign and withdraw for that identity.

**How it works.**
- The wallet itself calls `LinkWallet` with a fresh Google token. That token's nonce names the realm with `#link:<wallet address>`, so it was made for this wallet only.
- A link therefore needs both the wallet's own signature and a fresh Google sign-in. A stolen session key alone can't link anything.
- Links last 90 days. A new link replaces the old one, and `Unlink` removes it.
- Apps read links with `totient.IdentityOf(address)`.
- The web app waits up to 3 seconds for the Adena extension to load before it reports that Adena is missing.

### 10. Guestbook: a second app built on Totient

**What it does.** Leave one message per Google account. It shows that another realm can use Totient with a single import.

**How it works.** `guestbook/v2` is under 200 lines with comments, and has no login code of its own. It calls `totient.Authorize` for walletless users and `totient.IdentityOf` for linked wallets. Messages are cleaned before they are shown on `gnoweb`, and characters used to disguise text are refused.

### 11. The 2-of-3 key registry

**What it does.** Keeps Google's public keys on chain, so the login realm can check signatures without trusting any server.

**How it works.**
- GnoVM can't fetch Google's keys from the web, so attesters post them. A key becomes usable only after 2 of 3 attesters approve the same modulus and a public 3-hour delay passes.
- During the delay, any single attester can `Veto` the key. A key can be `Revoke`d, and the whole registry can be `Pause`d in an emergency.
- Changes to the attester list or the admin need a 48-hour public notice, which attesters can cancel.
- A keeper script compares the registry with Google every 6 hours.

### 12. Attack Lab

**What it does.** Lets anyone throw 15 known login attacks at the real verifier on mainnet and watch each one get refused.

**How it works.** The `lab` realm holds 15 forged tokens, including `alg: none`, a padding forgery, a signature bigger than the modulus, a duplicate JSON claim, an injected `jku` key URL, a token for another app and replays on another chain and realm. `TryAttack` runs one through the same parser and RS256 code that `Login` uses and records which rule stopped it. A control token signed by the lab's own key shows that the checks do pass valid input. The lab key is never put in the registry, so it can't be used to sign in. The realm counts forgeries that got through, and that count is 0.

### 13. Check a login yourself

**What it does.** Paste any sign-in transaction hash and your own browser re-checks it, with no need to trust our server.

**How it works.** The page fetches the raw transaction bytes and hashes them to make sure they match the hash you typed. It fetches Google's keys directly from Google, and then runs the RS256 check and the numbered rules in your browser.

### 14. Key watcher and public proof

**What it does.** The watcher shows, live, whether the keys on chain match the keys Google publishes. `/verify` shows what the chain holds for any identity or wallet.

**How it works.** The watcher downloads Google's published keys and reads each key from `keys/v2.Lookup`. A key whose value differs from Google's shows as "mismatch" in public. An active key that Google doesn't publish, usually because it was rotated out, shows as "unlisted". `/verify` reads sessions, links and records straight from the realms.

### 15. Realm Builder

**What it does.** Pick a template (one-person poll, one claim per person, linked-wallet gate or signed message board) and copy working Gno code that uses Totient.

**How it works.** The templates import `totient/v2`, use `Authorize` for walletless users and `IdentityOf` for wallets, and are checked with `gno lint`. The full guide is in [docs/INTEGRATE.md](docs/INTEGRATE.md).

## Add it to your realm

Your realm never handles JWTs, nonces or RSA keys. It gets one stable 64-character `identity`. The full guide is in [docs/INTEGRATE.md](docs/INTEGRATE.md), and [`guestbook/v2`](gno/r/nym-totient000/totient/guestbook/v2/guestbook.gno) is a small working example.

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

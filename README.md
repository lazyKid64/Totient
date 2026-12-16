<p align="center">
  <a href="https://totient-phi.vercel.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="logo/totient-banner-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="logo/totient-banner-light.svg" />
      <img alt="Totient — Google sign-in verified on chain for Gno.land (Click to open live app)" src="logo/totient-banner-dark.svg" width="100%" />
    </picture>
  </a>
</p>

<p align="center">
  <strong>Google sign-in, verified on chain, for Gno.land.</strong><br />
  A Gno realm checks the 2048-bit RS256 signature of a Google ID token itself using native <code>crypto/modexp</code>.<br />
  Any realm can then trust which Google account is acting — <strong>no wallet, no seed phrase, no off-chain identity oracle.</strong>
</p>

<p align="center">
  <a href="https://totient-phi.vercel.app"><strong>Live App ↗</strong></a> ·
  <a href="https://totient-phi.vercel.app/app">Sign In &amp; Rule Inspector</a> ·
  <a href="https://totient-phi.vercel.app/poll">Demo Poll</a> ·
  <a href="https://totient-phi.vercel.app/guestbook">Guestbook</a> ·
  <a href="https://totient-phi.vercel.app/lab">Attack Lab</a> ·
  <a href="https://totient-phi.vercel.app/trust">Trust Registry</a> ·
  <a href="docs/INTEGRATE.md">Integrate Guide</a> ·
  <a href="SECURITY.md">Security Review</a>
</p>

<p align="center">
  <img alt="Chain: onyx-1" src="https://img.shields.io/badge/Gno.land-onyx--1_live-050505?style=flat-square&labelColor=141418&color=6fd3a0" />
  <img alt="Realms: v1 & v2" src="https://img.shields.io/badge/Realms-v1_%26_hardened_v2-050505?style=flat-square&labelColor=141418&color=f2f2f2" />
  <img alt="RS256 Gas: 5.1M" src="https://img.shields.io/badge/RS256_Verify-5.11M_gas_(0.17%25_block)-050505?style=flat-square&labelColor=141418&color=6fd3a0" />
  <img alt="Wycheproof: 259/259" src="https://img.shields.io/badge/Wycheproof_RSA-259%2F259_passed-050505?style=flat-square&labelColor=141418&color=f2f2f2" />
  <img alt="Mutation Checks: 25/25" src="https://img.shields.io/badge/Mutation_Checks-25%2F25_killed-050505?style=flat-square&labelColor=141418&color=6fd3a0" />
</p>

---

## At a Glance

| Metric | Measured / Enforced Value |
| :--- | :--- |
| **User requirement** | A Google account (`openid` scope only — **0** wallets, **0** seed phrases, **0** emails/names on chain) |
| **RS256 verify gas** | **5,105,715 gas** on `onyx-1` (block `1,733,645`) — **0.17%** of a 3-billion-gas block |
| **Full `Login` gas** | **22.38M gas** (`v1`) / **24.31M gas** (`v2`, with events, expiry index & auto-pruning) |
| **Subsequent action gas** | **~9.08M – 10.29M gas** (cheap Ed25519 browser session signature checked via `totient.Authorize`) |
| **On-chain verification rules** | **20 numbered rules** — each returns its own rule-tagged error and is pinned by unit + mutation tests |
| **Key registry security (`keys/v2`)** | **2 of 3** attesters (all held by the team during the hackathon), public activation delay with veto (**24 h** on the `onyx-1` registry, **3 h** in the mainnet build), **48 h** governance timelock, emergency pause |

---

## Live Application (`totient-phi.vercel.app`)

Built for the **Gnome Tavern Hackathon** and running live against the deployed `v2` realms on `onyx-1`:

<p align="center">
  <a href="https://totient-phi.vercel.app">
    <img src="logo/totient-ad-poster.svg" alt="Totient — No Wallet, No Seed Phrase. Google sign-in verified on Gno.land" width="100%" />
  </a>
</p>

---

## Complete Feature Overview

Every piece of Totient is inspectable both in the web app and directly on `gnoweb`:

- **On-Chain 2048-Bit RS256 Verification (`p/nym-totient000/rs256`)** — Verifies Google's `RSASSA-PKCS1-v1_5` SHA-256 signatures inside GnoVM using native `crypto/modexp` (`e = 65537` fixed, odd 2048-bit modulus, `sig < n`). Uses **encode-then-compare** (RFC 8017 §8.2.2) in constant time rather than parsing ASN.1 padding, eliminating the entire Bleichenbacher-2006 / BERserk forgery class. Passes all **259** applicable Wycheproof RSA-2048 SHA-256 test vectors.
- **Zero-Ambiguity Strict JWT Parser (`p/nym-totient000/jwt`)** — Enforces canonical unpadded base64url (rejects non-zero unused trailing bits so each byte string has exactly one valid encoding), custom strict RFC 8259 JSON (no duplicate keys, max depth 4, strict UTF-8, no lone surrogates, differentially fuzzed against Go's decoders), and refuses key-injection headers (`jku`, `jwk`, `x5u`, `x5c`, `x5t`, `crit`, `zip`, `enc`).
- **Non-Extractable Browser Session Keys (`web/src/lib/session.ts`)** — Generates a one-time **WebCrypto non-extractable Ed25519** key pair kept in IndexedDB (`sessionStorage` fallback only where WebCrypto Ed25519 is absent). Page scripts can request signatures, but the private key bytes can never be exported.
- **Cryptographic Context-Bound Nonces & Single-Use Login (`totient/v1`, `totient/v2`)** — Google signs `nonce = base64url(SHA256(field("totient/v1/nonce") | field(chainID) | field(loginRealm) | field(sessionPub) | field(u64be(sessionExpiry))))`. A captured token cannot be used with another key, on another chain, in another realm, or a second time (Rule 16).
- **Cheap, Frame-Bound Action Authorization (`totient.Authorize`)** — Once logged in, every action is a lightweight Ed25519 signature over `(tag, chainID, loginRealm, callerRealm, action, seq)`. Crucially, `callerRealm` is read from Gno's `cur.Previous().PkgPath()` call frame — never passed as an argument — making cross-realm signature replay and intermediate-realm phishing impossible.
- **Dual Integration Paths: Walletless Sessions + Optional Wallet Linking (`LinkWallet` / `IdentityOf`)** — Realms can accept session-key calls via `Authorize`, wallet calls via `IdentityOf(caller)`, or both. In `totient/v2`, linking an Adena/`gnokey` wallet requires **both** a direct wallet transaction (`prev.IsUserCall()`) **and** a fresh Google sign-in whose nonce explicitly names `#link:<wallet>` — so even a compromised 1-hour session key cannot hijack an account. Links last 90 days and support `Unlink`.
- **On-Chain Session Lifecycle & Storage Deposit Reclamation (`totient/v2`)** — Supports explicit session-signed **`Logout`** (`totient:logout`), automatic bounded pruning of expired sessions and nonces on every login via ordered expiry trees (`sessionExp`, `nonceExp`), and a permissionless **`Prune(max)`** entry point that refunds freed storage deposits to the caller.
- **Hardened 2-of-3 Key Registry & Automated Keeper (`keys/v2`, `keeper.mjs`)** — 2-of-3 fresh attester keys (exposed hackathon deployer refused), current-attester vote counting, multi-modulus proposals per `kid` (`kid/fingerprint` prevents griefing), **3 h public activation delay**, single-use per-attester `Veto` with threshold override, permanent `(kid, modulus)` revocation, **zero-delay 30-day renewal** for keys that already served, 1-attester emergency **`Pause`**, **48 h governance timelock** with two-step `AcceptAdmin` and `CancelGovernance`, `chain.Emit` events, plus a 6-hourly GitHub Actions cron (`keeper.yml`) comparing Google's live JWKS against on-chain state.
- **Pseudonymous identities, no email, name or photo** — Requests OAuth `openid` scope **only** (never `email` or `profile`). Realms receive `Identity = hex(SHA256(field("totient/v1/id") | field(issuer) | field(clientID) | field(sub)))`, stable across `v1` and `v2`.
- **Untrusted Gas Relayer with Fail-Closed Spend Guard (`web/src/lib/guard.ts`, `relayer.ts`)** — Pays gas for walletless users without custody; runs full off-chain `jose` + chain prechecks before spending gas; uses Upstash Redis for a distributed signing mutex (preventing serverless sequence collisions), idempotency keys, per-IP / per-account / global rate limits, a 5 GNOT balance floor, and a 3 GNOT/day gas budget (failing closed if Redis is unreachable), hardened with strict CSP, SHA-256 script hashes, SRI, COOP, and HSTS.
- **On-Chain Attack Lab (`totient/lab`) & Live "Try to Break It" Self-Attacks (`/app#break`)** — 15 crafted forgery/malformed tokens + 1 honest control executed on chain through the login realm's own verification pipeline (`forgeries: 0`), plus 3 interactive self-attack buttons on `/app` that let signed-in users attempt token replay, vote-signature reuse, and cross-realm signature spending against their own live session and inspect the chain's exact panic refusal.
- **Markdown-Sanitized Reference Apps (`poll/v2`, `guestbook/v2`, `probe`)** — Sanitized `gnoweb` `Render` (`p/nt/markdown/sanitize/v0`), strict rejection of Unicode control, bidi-override, and zero-width disguising characters, pagination, JSON view helpers, and chain events.

---

## How a Login & Action Work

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

---

## How Gno.land Can Use Totient

Totient is built as general-purpose public infrastructure for Gno.land — two stateless packages (`p/rs256`, `p/jwt`) and an importable identity realm (`totient/v2`) that unlock capabilities across the Gno ecosystem:

1. **Zero-Friction "Try Before Wallet" Onboarding for Consumer Realms (`boards2`, Social, Games, Polls)**
   New visitors arriving at a Gno app can post, comment, vote, or claim starter items in **3 seconds** using their existing Google account and a gas relayer — no browser extension install or 12-word seed ceremony upfront. When they later install Adena, `totient/v2.LinkWallet` binds their wallet to the **exact same `Identity`**, preserving all prior history and reputation.
2. **Sybil-Hardened Faucets, Namespace Subsidies & Starter Grants (`faucet.gno.land`, `r/sys/users`)**
   Instead of relying solely on off-chain CAPTCHAs or easily rotated IPs, on-chain faucets, hackathon micro-grant realms, and username reservation subsidies can require `totient.Authorize` / `totient.IdentityOf` to enforce strict per-Google-account rate limits directly inside GnoVM.
3. **Independent Web2 + Web3 Two-Factor Security (2FA) & Social Wallet Recovery**
   High-value Gno smart accounts, DAO treasuries, and realm admin functions can require **both** a native Gno wallet signature **and** a fresh `totient.Authorize` proof — splitting compromise risk across two completely independent cryptographic roots (secp256k1/Ed25519 hardware wallet + Google RS256 OAuth). Lost wallet keys can initiate a time-locked recovery proven on chain by the owner's linked Google identity.
4. **One-Account-One-Voice Community Signaling & Verified Contributor Payouts (`GovDAO` RFCs, Bounties)**
   Token-weighted voting favors large holders; Totient gives Gno realms lightweight one-Google-account-one-vote signaling for developer RFCs, hackathon community awards, and public feedback, while `totient.AddressOf(identity)` lets grant/bounty realms pay GNOT directly to a contributor's linked wallet.
5. **Drop-In `p/rs256` & `p/jwt` Foundation for GitHub OIDC, Apple Sign-In & Verifiable CI/CD Provenance**
   Because `gno.land/p/nym-totient000/rs256` and `jwt` are pure Gno packages powered by `crypto/modexp`, the exact same verification engine extends to **Apple Sign-In**, **Microsoft Entra**, and **GitHub Actions OIDC tokens** — enabling on-chain package registries or governance realms to verify cryptographically that a deployment or release attestation came from a specific GitHub repository workflow.
6. **Path to `GovDAO`-Governed & Validator-Attested Identity**
   `keys/v2` already implements two-step `TransferAdmin` / `AcceptAdmin` behind a 48-hour public timelock so registry governance can hand straight over to **`GovDAO`**, serving as an immediate production bridge toward validator-attested JWK consensus (Aptos AIP-67 style) and ZK-blinded `sub` proofs.

---

## Integrate Into Your Realm in 10 Lines

Full details live in **[docs/INTEGRATE.md](docs/INTEGRATE.md)** and the 60-line reference realm **[`guestbook/v2`](gno/r/nym-totient000/totient/guestbook/v2/guestbook.gno)**. Your realm never touches JWTs, nonces, or RSA keys — it receives one stable 64-char hex `identity`:

```go
package myrealm

import totient "gno.land/r/nym-totient000/totient/v2"

// Path A — Walletless user (browser session key + relayer paying gas)
func Act(cur realm, payload, sessionPubHex string, seq int64, sigHex string) string {
	id := totient.Authorize(cross(cur), sessionPubHex, "myrealm:"+payload, seq, sigHex)
	// id is guaranteed to be the verified Google account's stable Totient identity
	return id
}

// Path B — User calling directly from a linked Gno wallet (Adena / gnokey)
func ActWithWallet(cur realm, payload string) string {
	id, ok := totient.IdentityOf(cur.Previous().Address())
	if !ok {
		panic("myrealm: wallet is not linked to a Google identity")
	}
	return id
}
```

---

## Check it yourself

Every claim on the site can be checked without trusting our server:

- **`/check`**: paste any login transaction hash. Your browser downloads the raw transaction, checks it hashes to what you pasted, decodes it, fetches Google's keys straight from Google, and re-verifies the RS256 signature and the realm's rules with WebCrypto.
- **`/verify`**: a public proof for any identity or linked wallet: wallet link, votes and guestbook entry, read live from the realms.
- **Key watcher** (on `/trust`): compares Google's published keys with the on-chain registry every minute, so a fake key would show up in public during its delay.
- **`/build`**: pick a preset (one-person poll, one claim per person, wallet gate, message board) and copy realm code that imports Totient. Each preset is type-checked with `gno lint`, and the bytes it shows match the login realm's `ActionMessage`.

## v2: The Hardened Realms

A 17-finding security review (documented in full in **[SECURITY.md](SECURITY.md)**) led to a second generation of realms. Because deployed Gno code is immutable, `v2` ships at new package paths while `v1` remains live:

- **`keys/v2`:** 2 of 3 attesters on fresh keys (held by the team during the hackathon) (the exposed hackathon deployer key is refused in every role). Attester-set and admin changes wait **48 h** in public, admin hand-over is two-step (`TransferAdmin` → `AcceptAdmin`), threshold attesters can `CancelGovernance`, approvals count only current attesters, revocation is permanent per `(kid, modulus)`, keys that already served can be renewed without a new activation-delay outage, and any attester can `Pause` the registry in an emergency.
- **`totient/v2`:** `LinkWallet` requires a direct wallet call with a fresh Google sign-in whose nonce explicitly names `#link:<wallet>`, preventing a stolen session key from linking an attacker's wallet. Links expire after 90 days and support `Unlink`. Adds on-chain `Logout`, ordered expiry auto-pruning + public deposit-reclaiming `Prune`, `nbf` and non-negative `iat` checks, `VerifyWithModulus`, and `chain.Emit` events on every state transition. Identities match `v1`.
- **`poll/v2` & `guestbook/v2`:** Markdown-sanitized `gnoweb` pages (`p/nt/markdown/sanitize/v0`), strict refusal of Unicode control/bidi/zero-width disguising characters, `chain.Emit` events, pagination, and JSON query endpoints.

The web app targets `v2` by default (`NEXT_PUBLIC_TOTIENT_VERSION=v2`). To deploy `v2`, run `scripts/deploy-keys-v2.sh`, then `scripts/deploy-v2.sh` (see **[docs/DEPLOY.md](docs/DEPLOY.md)**).

---

## Totient Account (beta)

A GNOT balance keyed by a Google identity: [`totient/account`](gno/r/nym-totient000/totient/account/account.gno), a standalone realm on top of `totient/v2`.

- **Receive:** anyone with a wallet can deposit to your share link (`/account?to=<identity>`).
- **Spend:** pay another Google user, or send to any `g1` address, with the browser session key. No wallet, no seed phrase, and the relayer pays the gas. The recipient and the amount are part of what the session key signs, so the relayer cannot change them.
- **Leave:** a linked Adena wallet can withdraw directly, without the relayer.

| Limit | Enforced by the realm |
| --- | --- |
| One identity | 5 GNOT |
| One browser session | 2 GNOT |
| The whole realm | 25 GNOT |

It is an **unaudited beta**; keep small amounts in it. [SECURITY.md](SECURITY.md#totient-account-beta) lists what can go wrong. It is off in the web app until `NEXT_PUBLIC_ACCOUNT_REALM` is set. Deploy it after the v2 realms with `scripts/deploy-account.sh`.

## Live Deployments on `onyx-1`

Deployed and enabled by the `onyx-1` approvals oracle on `2026-12-09` (`v1` & core) and `2026-12-10` (`v2`):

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

---

## The 20 On-Chain Rules & Where Each Is Enforced

Every rule fails with its own named error referencing the rule number. Each rule has a dedicated unit test that trips it, and **25/25 mutation checks** (`12/12` in `keys/v2`, `13/13` in `totient/v2`) confirm that deleting any check causes tests to fail.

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

---

## Threat Model, Trust Model & Honest Limits

| Attacker | What They Try | Why It Fails |
| :--- | :--- | :--- |
| **Token Forger** | Craft a JWT without Google's private key: Bleichenbacher padding garbage, `alg: none`, `jwk` header injection, `sig >= n`, duplicate JSON claims, non-canonical base64url | Stopped by **Rules 1–9**. All 15 forgery vectors are deployed in [`totient/lab`](gno/r/nym-totient000/totient/lab/lab.gno) and verifiable on chain. |
| **Token Thief** | Replay a captured Google ID token | `nonce` binds the token to the victim's non-extractable browser session key (**Rule 14**), and each nonce works once (**Rule 16**). |
| **Mempool Front-Runner** | Copy a pending `Login` transaction | Can only open the session for the victim's `sessionPub`, whose private half never left the victim's browser IndexedDB. |
| **Malicious Relayer** | Alter a vote/message or spend a user's signature in another realm | `ActionMessage` binds the exact `action`, `seq`, and `cur.Previous().PkgPath()` (**Rule 18**). A relayer can withhold service, never forge or redirect. |
| **Cross-Chain / Cross-Realm Replay** | Reuse a token or action signature on another chain, login realm, or importing realm | `chainID`, `loginRealm`, and `callerRealm` are length-prefixed inside every hashed/signed payload (**Rules 14 & 18**). |
| **Session-Key Thief (XSS)** | Exfiltrate the session key or permanently hijack the victim's wallet link | Key is **non-extractable WebCrypto** in IndexedDB, expires in ≤1 h, and in `totient/v2` cannot call `LinkWallet` (which requires a fresh Google OAuth token naming the wallet + the wallet's own signature). |
| **Rogue Attester / Compromised Admin** | Slip in a fake Google key or swap attesters silently | `keys/v2` requires **2 of 3** attesters (team-held during the hackathon), a public delay (**24 h** on `onyx-1`, **3 h** in the mainnet build) with single-attester `Veto` and emergency `Pause`, and a **48 h** public notice on governance changes that threshold attesters can `CancelGovernance`. |
| **Attack Lab Misuse** | Submit an Attack Lab control token to `Login` | The lab's RSA key is never registered in `keys` / `keys/v2`, so `Login` rejects it at **Rule 5**. |

### Trust Model & Honest Limits

- **One attested boundary:** GnoVM cannot fetch `https://www.googleapis.com/oauth2/v3/certs` directly, so `2 of 3` attesters post Google's rotating keys behind a public delay (24 h on `onyx-1`, 3 h in the mainnet build), veto window, 30-day expiry, and emergency pause. Everything after `keys/v2.Lookup` is verified deterministically on chain.
- **Pseudonymous, not anonymous:** Totient requests only the `openid` scope (no email, name, or photo). However, Google's global per-account `sub` string sits inside the JWT in the public `Login` transaction. Hiding `sub` on chain requires a ZK proof over the JWT (see comparison below), which is the natural next step on the roadmap.
- **Not a native coin account:** A Totient `Identity` is verified by realms calling `Authorize` or `IdentityOf`; walletless users rely on a relayer for gas unless they also link a Gno wallet.
- **Not proof of personhood:** One Google account equals one Totient identity, which raises sybil friction for consumer apps and polls without claiming one-human uniqueness.

---

## Measured Gas (`onyx-1` & `gno v1.8.1-rc.1`)

On `onyx-1` itself, verifying a real 2048-bit Google RS256 signature consumes **5,105,715 gas** — within **31 gas** of local `gno v1.8.1-rc.1` node measurements:

| Operation on `onyx-1` | Block | Measured `onyx-1` Gas | Local Node Estimate |
| :--- | ---: | ---: | ---: |
| `ProbeRS256`: verify a real 2048-bit RS256 signature | `1,733,645` | **5,105,715** | `5,105,746` |
| `ProbeTampered`: 1 byte altered, rejected | `1,733,648` | **4,409,820** | `4,409,882` |
| `poll.Vote` from a live Google sign-in | `1,762,995` | **10,016,633** | `10,016,598` |
| `keys/v2.ProposeKey`: 1st approval / 2nd approval (threshold) | `1,763,577` / `1,763,594` | **11,860,838** / **14,378,695** | — |

### `v1` vs `v2` End-to-End Transaction Gas

| Transaction | `v1` Realms | `v2` Hardened Realms |
| :--- | ---: | :--- |
| **`Login`** (parse, RS256 `modexp`, claims, nonce, replay, session) | `22,377,847` | `24,308,233` *(adds `chain.Emit`, expiry index & auto-pruning)* |
| **`poll.Vote`** (Ed25519 session signature via `Authorize`) | `10,016,598` | `10,292,887` |
| **`guestbook.Sign`** (reference importer via `Authorize`) | `9,077,500` | `10,232,292` |
| **Link a wallet** | `8,278,212` (`LinkAddress`, session sig) | `25,364,988` (`LinkWallet`, full fresh RS256 check) |
| **`Logout`** (end session early on chain) | — | `9,527,705` |
| **`lab.TryAttack`** (1 attack vector evaluated & recorded) | `19.7M – 22.6M` | — |

---

## How Totient Compares

| Approach | What Proves the User | On-Chain Trust Assumption | Privacy | Off-Chain Infrastructure Needed |
| :--- | :--- | :--- | :--- | :--- |
| **Totient (Gno.land)** | Google's raw RS256 signature checked directly inside a Gno realm via `crypto/modexp` | 2-of-3 attesters post Google's JWKS behind a 3 h public delay & veto | Pseudonymous (`sub` is public; zero email/name) | **None** beyond a standard Google OAuth redirect (optional gas relayer) |
| **ZK OAuth** *(Sui zkLogin, Aptos Keyless)* | Groth16 ZK proof of a valid RS256 JWT | Validators or governance publish provider JWKS | `sub` hidden behind a user salt | Heavy ZK proving service + ceremony/circuits |
| **Email DKIM Proofs** | Mail server's RSA DKIM signature over an email | DNS-published DKIM keys mirrored on chain | Domain or email address exposed unless wrapped in ZK | User must send an email + DKIM parser/prover |
| **Passkeys (WebAuthn)** | Device P-256 hardware signature | None beyond the chain | Unlinked to any Web2 identity | Per-device passkey sync; no Google account recovery |

---

## Run Locally & Verify Every Test Suite

### Quick Local Demo with Your Own Google Account

`./scripts/local-demo.sh` boots a local `gnodev` node with every realm, registers Google's live JWKS with the 3 h delay set to `0` (in that local copy only), and serves the web app at `http://localhost:3000` (`onyx-1` is untouched). Requires `GNOROOT` with `gnodev` built from `gno v1.8.1-rc.1` and `http://localhost:3000/app` in your OAuth client's redirect URIs.

### Verification Commands

Requires `gno` CLI built from `gno v1.8.1-rc.1` (see **[docs/DEPLOY.md](docs/DEPLOY.md)**), Go 1.25+, Python 3 with `cryptography`, and Node 22+:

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

# 5. Web app: TypeScript, ESLint, Prettier, and 38 Vitest unit tests (pinned to Gno byte vectors)
cd web && npm ci && npm run check && cd ..

# 6. Full browser-to-chain E2E (gnodev + Next.js production build + relayer against a local RSA key)
./scripts/web-e2e.sh                 # v1 realms
E2E_VERSION=v2 ./scripts/web-e2e.sh  # v2 hardened realms
```

All cryptographic test fixtures are deterministically generated — never hand-edited — via `tools/gen_rs256_tests.py` (Wycheproof + custom padding forgeries), `tools/gen_jwt_tests.py`, `tools/gen_v1_tests.py`, `tools/gen_v2_tests.py`, `tools/gen_lab.py`, and `tools/gen_web_vectors.py` (pinning TypeScript & Gno byte encoders together).

---

## Repository Layout

| Path | Contents |
| :--- | :--- |
| [`gno/p/nym-totient000/`](gno/p/nym-totient000/) | Stateless pure-Gno packages: **`rs256`** (encode-then-compare RSA-2048 verifier) and **`jwt`** (canonical base64url + strict RFC 8259 JSON + claim/nonce/identity engine) |
| [`gno/r/nym-totient000/totient/`](gno/r/nym-totient000/totient/) | On-chain realms: **`keys`** & **`keys/v2`**, **`v1`** & **`v2`** login realms, **`poll`** & **`poll/v2`**, **`guestbook`** & **`guestbook/v2`**, **`lab`** (Attack Lab), and **`probe`** (gas benchmark) |
| [`web/`](web/) | Next.js 16 web application, WebCrypto IndexedDB session manager, Upstash-guarded gas relayer API, and `scripts/keeper.mjs` ([web/README.md](web/README.md)) |
| [`docs/`](docs/) | [Realm Integration Guide (`INTEGRATE.md`)](docs/INTEGRATE.md), [Deployment Guide (`DEPLOY.md`)](docs/DEPLOY.md), and live app screenshots |
| [`SECURITY.md`](SECURITY.md) | Full 17-finding security audit, threat analysis, `v2` architectural fixes, and mutation/fuzzing verification summary |
| [`scripts/`](scripts/) | Idempotent `onyx-1` deploy scripts (`deploy-core.sh`, `deploy-app.sh`, `deploy-keys-v2.sh`, `deploy-v2.sh`), `day1-probe.sh`, `local-demo.sh`, and `web-e2e.sh` |
| [`tools/`](tools/) | Cryptographic fixture generators, Go differential fuzzer (`tools/fuzz/`), real-node integration runner, and `jwkshex` Google JWKS fetcher |
| [`testdata/`](testdata/) | Wycheproof RSA-2048 SHA-256 test vectors and pinned Google JWKS snapshots |
| [`logo/`](logo/) | Official Totient 2D vector logos, light/dark variants, transparent glyph, and adaptive README banners |

---

<p align="center">
  <sub>Built for the <strong>Gnome Tavern Hackathon</strong> on Gno.land · Testnet demo · Not affiliated with Google.</sub>
</p>

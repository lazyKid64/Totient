# Security review and fixes

Totient was reviewed against its own code, Gno's realm security guides (`docs/resources/gno-security*.md` in the gno repository), the JWT best-current-practice draft, and how Sui zkLogin and Aptos Keyless handle the same problems. This file lists every finding and what was done about it.

Deployed Gno code cannot be edited, so on-chain fixes ship as new realms: `keys/v2`, `totient/v2`, `poll/v2` and `guestbook/v2`. The v1 realms stay live. The web app switches to v2 once the v2 registry's keys pass their 3-hour public delay (`NEXT_PUBLIC_TOTIENT_VERSION`).

## What held up

No finding allows forging a login, replaying a token or a signature into another context, or relaying a signed action into another realm.

- **RS256:** builds the full expected PKCS#1 v1.5 block (with the exact DigestInfo) and compares it in constant time, instead of parsing the padding. This blocks the Bleichenbacher-2006 and BERserk family of forgeries. It requires a 2048-bit odd modulus, e = 65537, a 256-byte signature and signature < modulus. It passes all of Wycheproof's applicable vectors.
- **JWT:** canonical base64url and strict JSON (duplicate keys, depth limit, UTF-8 and surrogates, number grammar). `alg` must be exactly RS256; `jku`, `x5u` and `jwk` headers are refused. It checks `iss`, `aud` (a single string), `azp`, `exp`, `iat` and a nonce that binds chain, realm, session key and expiry.
- **Signed messages:** every hash and signed message is length-prefixed and domain-separated. The calling realm comes from the call frame, never from an argument.
- **Caller checks:** all use the previous realm, never the transaction's origin caller, so phishing through an intermediate realm does not work.

## Findings

| # | Severity | Finding | Fix | Where |
| --- | --- | --- | --- | --- |
| 1 | High | A stolen session key (one hour) could sign `totient:link:<attacker wallet>` and permanently tie the victim's identity to the attacker's wallet in every importing realm. | `LinkWallet` needs a fresh Google token whose nonce names the wallet, sent by that wallet. Links expire after 90 days, `Unlink` removes them, and both emit events. | `totient/v2` |
| 2 | Medium | The registry's admin, only attester (1 of 1) and deployer were one exposed key. The 3 h delay protected nothing, because the same key could change attesters or the admin instantly. | 2 of 3 attesters on fresh keys, written in at deploy (the exposed key is refused). Attester-set and admin changes wait 48 h in public; the admin hand-over is two-step; threshold attesters can cancel a scheduled change. | `keys/v2`, `scripts/deploy-keys-v2.sh` |
| 3 | Medium | Approvals and revoke votes from removed attesters kept counting. | Every approval and vote is counted against the current attester set. | `keys/v2` |
| 4 | Medium | Revoking a key and proposing it again cleared the revocation. A wrong modulus posted first for a kid blocked the right one. One attester could veto every new key forever. | Revocation is permanent per (kid, modulus). Several moduli can be pending for one kid. Each attester can veto a given key once, and threshold attesters can override with a fresh delay. | `keys/v2` |
| 5 | Medium | Google rotates keys about weekly; an expired kid could not be renewed without a revoke and a new 3 h wait. | A key that already served can be renewed by threshold attesters with no new delay. `scripts/keeper.mjs` watches Google's keys, and a 6-hourly GitHub check alerts before anything expires. | `keys/v2`, `web/scripts/keeper.mjs` |
| 6 | Medium | No emergency brake. | Any one attester or the admin can pause the registry, which stops all logins at once. Unpausing needs threshold attesters. | `keys/v2` |
| 7 | Medium | Relayer limits lived in memory per serverless instance and were counted before validating the request, so one IP could lock everyone out. The leftmost `X-Forwarded-For` was trusted. | Durable limits in Redis (Upstash) that refuse to pay when Redis is down. Order: same-origin and size checks, then per-IP, validation and precheck, then per-identity, global, balance-floor and daily-gas-budget checks. Client IP from Vercel's own headers. | `web/src/lib/guard.ts` |
| 8 | Medium | Two serverless instances could sign with the same relayer sequence, and retries could double-submit. | A Redis lock around signing, plus idempotency keys per session and sequence. | `web/src/lib/relayer.ts`, `guard.ts` |
| 9 | Medium | `/api/break` replay relayed a 40M-gas login for any well-formed token. `/api/lab` accepted ids that always fail. | Replay only resends the token that opened that session. The lab accepts only its 16 attack ids. | `web/src/app/api/` |
| 10 | Medium | No Content-Security-Policy or security headers. The session key was extractable hex in `sessionStorage`. | CSP on every page (`connect-src 'self'`, and on the landing page a script allowed by hash only), nosniff, no-referrer, frame denial, COOP, HSTS and SRI. The session key is a non-extractable WebCrypto Ed25519 key in IndexedDB. | `web/next.config.ts`, `web/src/lib/session.ts` |
| 11 | Medium (privacy) | The UI said "stored nowhere" and the README called `sub` opaque. `sub` is Google's global account number and is public in every login transaction. | Wording now says pseudonymous, not anonymous, everywhere. The Trust page names zero-knowledge proofs as the fix. | web, README |
| 12 | Low | `Render` allowed markdown link and image injection (guestbook, poll), and a `kid` could break out of its backticks. Bidi and zero-width characters were allowed. | `p/nt/markdown/sanitize` on every free-text slot, kids restricted to `[A-Za-z0-9._-]`, and those characters refused. The guestbook page is paged and has a JSON listing. | v2 realms |
| 13 | Low | Sessions and used nonces were never deleted, so storage paid by the relayer grew forever. There was no logout. | Expired sessions and nonces are pruned on each login and by a public `Prune` (whoever frees storage gets the deposit back). `Logout` is signed by the session key. | `totient/v2` |
| 14 | Low | No chain events, so indexers and alert bots could not watch the registry's delay window. | `chain.Emit` for every login, authorization, logout, link, key proposal, approval, veto, revocation, pause and governance change. | v2 realms |
| 15 | Low | `nbf` was ignored; a huge negative `iat` could overflow `exp - iat` (not exploitable without Google's key). | `nbf` is honoured and a negative `iat` is refused. | `totient/v2` |
| 16 | Low | The web app and the realm trimmed whitespace differently (U+0085, U+FEFF), so the relayer could pay for guestbook transactions bound to fail. | Both refuse those characters outright. | `web/src/lib/guestbook.ts`, `guestbook/v2` |
| 17 | Info | The exported `Verify` takes any modulus, so an integrator could mistake it for an authentication check. | Renamed `VerifyWithModulus` and documented as demo-only; realms must use `Authorize`. | `totient/v2` |

## Not fixed, by design or for later

- **Public `sub`:** a design without zero-knowledge proofs puts the token on chain. The fix is a ZK proof of the token, as zkLogin and Keyless do, and it is on the roadmap.
- **Attested keys:** the chain cannot fetch Google's keys, so people attest them. The long-term fix is validator consensus on the keys, as in Aptos AIP-67.
- **Testnet key handling:** the testnet `keys/v2` admin and attester keys (deployed in block 1763396) are distinct from the exposed deployer, but they were made on one PC, and their recovery words passed through a private chat. They are fine for a testnet demo, not for value. On mainnet, each attester would make its key offline on its own device, and the admin would be a multisig.
- **XSS can still sign:** a non-extractable key cannot be copied, but injected script can sign with it while the page is open. Sessions last at most an hour, and since finding 1 a session cannot take over an account.
- **Sybil resistance:** one identity per Google account is not proof of personhood.

## Totient Account (beta)

`totient/account` holds real GNOT and has had no outside audit. The caps (5 GNOT per identity, 2 per session, 25 in the realm) bound the loss; these risks remain:

- **Forged sign-ins.** The team holds all three `keys/v2` attester keys. Two of them could approve a fake Google key and, after the 3 h public delay, sign in as anyone and spend their balance.
- **Pause.** One attester or the admin can pause the registry, which freezes every deposit and every way out, linked wallets included, until two attesters unpause it. If the attester keys were lost while paused, the coins would be stuck.
- **Losing Google access.** Without the Google account only a linked wallet can withdraw, and links expire. Link a wallet before you need it. If Google's keys in the registry were ever left to go stale, sessions could not be opened and the same applies.
- **Deposits to nobody.** The realm cannot tell whether an identity has ever signed in, so a deposit made outside the web app to a mistyped identity is locked for good. The web app and the relayer refuse unless the chain confirms the identity.
- **Filling the realm.** Anyone can use up the 25 GNOT cap with their own coins, which blocks new deposits. Nobody loses a balance.

## How it is tested

- **Gno unit tests** for every package and realm, including each v2 fix.
- **Mutation checks:** 12 of 12 for `keys/v2` and 13 of 13 for `totient/v2` fail the tests when applied.
- **Differential fuzzing** of the deployed JWT base64url and JSON parsers against Go's own decoders (`tools/fuzz/run.sh`), with no differences found.
- **End-to-end tests** of the real web app, relayer and a local gno.land node, for both v1 and v2 (`E2E_VERSION=v2 scripts/web-e2e.sh`).
- **The Attack Lab:** 15 forged tokens and a control, refused by the live login code on onyx-1.

## Reporting

Open an issue on GitHub. Please do not include working exploits for the live testnet deployment in public: ask for a private channel in the issue instead.

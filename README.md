# Totient

**Google sign-in, verified on chain, for Gno.land.** A Gno realm checks the RS256 signature of a Google ID token itself, with the native `crypto/modexp`. Any realm can then trust which Google account is acting, with no wallet and no seed phrase. Built for the Gnome Tavern Hackathon on the onyx-1 testnet.

- **Try it:** the web app in [`web/`](web/) (sign in, vote, run the Attack Lab).
- **Build on it:** [docs/INTEGRATE.md](docs/INTEGRATE.md) and the 60-line example realm [`guestbook`](gno/r/nym-totient000/totient/guestbook/guestbook.gno).
- **Deploy it:** [docs/DEPLOY.md](docs/DEPLOY.md).
- **Security:** [SECURITY.md](SECURITY.md) lists every review finding and its fix.

## v2: the hardened realms

A security review (see [SECURITY.md](SECURITY.md)) led to a second generation of realms. Deployed Gno code can't be edited, so they ship at new paths, and v1 stays live:

- **`keys/v2`:** 2 of 3 attesters on fresh keys. Changes to the attesters or admin wait 48 h in public, and the admin hand-over is two-step. Approvals count only current attesters, revocation is permanent, keys that already served can be renewed, and any attester can pause the registry in an emergency.
- **`totient/v2`:** linking a wallet needs a fresh Google sign-in whose nonce names that wallet, so a stolen session key can't take over an account. Links expire after 90 days and can be undone. It adds `Logout`, pruning of expired sessions and nonces, `nbf`/`iat` checks, and a chain event for every change. Identities are the same as in v1.
- **`poll/v2`, `guestbook/v2`:** markdown-safe pages (`p/nt/markdown/sanitize`), refusal of disguising characters, events, paging.

The web app switches between generations with `NEXT_PUBLIC_TOTIENT_VERSION`; it moves to v2 once the v2 registry's keys pass their 24-hour public delay. To deploy v2, run `scripts/deploy-keys-v2.sh`, then `scripts/deploy-v2.sh`.

## Live on onyx-1

Deployed and enabled by the approvals oracle on 2026-12-09. Google's two signing keys were proposed at blocks 1737469 and 1737476 and become usable after the registry's 24-hour public delay.

| Package | Block | Deploy gas |
| --- | --- | --- |
| `gno.land/p/nym-totient000/rs256` | 1733620 | 11,854,675 |
| `gno.land/p/nym-totient000/jwt` | 1735963 | 28,622,370 |
| `gno.land/r/nym-totient000/totient/keys` | 1735977 | 20,846,274 |
| `gno.land/r/nym-totient000/totient/v1` | 1737503 | 20,307,712 |
| `gno.land/r/nym-totient000/totient/poll` | 1737551 | 13,147,114 |
| `gno.land/r/nym-totient000/totient/lab` | 1737596 | 32,437,938 |
| `gno.land/r/nym-totient000/totient/guestbook` | 1737610 | 9,951,188 |
| `gno.land/r/nym-totient000/totient/probe` | 1733632 | |
| First demo poll opened (`CreatePoll`) | 1737626 | 4,641,708 |

## How a login works

```
 Browser                          Google                     Gno chain (onyx-1)
 ───────                          ──────                     ──────────────────
 1. make ed25519 session key
 2. nonce = H(chain, login realm,
    session pubkey, expiry)  ──▶  3. sign in, return an
                                     RS256 ID token whose
                                     nonce is that hash
 4. send token + pubkey ──────────────────────────────────▶  5. v1.Login checks rules 1-17:
    (directly, or via a relayer                                 parse, key from registry, RS256,
     that only pays gas)                                        claims, nonce, replay, session
                                                             6. session opened: pubkey ↦ identity
 7. sign actions with the session key ────────────────────▶  8. any realm calls totient.Authorize
                                                                (rule 18) and learns the identity
```

The token proves the Google account. The nonce ties that proof to one session key, one chain, one login realm and one expiry, so a stolen token is useless with any other key. Every later action is a cheap ed25519 signature that names the realm it is meant for.

## The packages

| Piece | Path | What it does |
| --- | --- | --- |
| RS256 verifier | `gno.land/p/nym-totient000/rs256` | Encode-then-compare PKCS#1 v1.5 for 2048-bit keys with e = 65537 |
| Strict JWT parser | `gno.land/p/nym-totient000/jwt` | Canonical base64url, strict JSON, header and claim rules, nonce and identity derivation |
| Key registry | `gno.land/r/nym-totient000/totient/keys` | Google's signing keys, posted by attesters behind a threshold, a 24 h public delay, vetoes, revocation and 30-day expiry |
| Login realm | `gno.land/r/nym-totient000/totient/v1` | `Login`, `Authorize`, `LinkAddress`, `IdentityOf`, `AddressOf`, `SessionOf`, `Verify` |
| Demo poll | `gno.land/r/nym-totient000/totient/poll` | One vote per Google account, signed by the session key |
| Attack Lab | `gno.land/r/nym-totient000/totient/lab` | 15 forged or malformed tokens plus an honest control, each run through the login realm's own `Verify`; results are recorded on chain |
| Example importer | `gno.land/r/nym-totient000/totient/guestbook` | The integration guide's example: session-key and linked-wallet paths |
| Key registry v2 | `gno.land/r/nym-totient000/totient/keys/v2` | 2 of 3, current-set counting, permanent revocation, renewal, pause, 48 h governance delay, events |
| Login realm v2 | `gno.land/r/nym-totient000/totient/v2` | `Login`, `Authorize`, `Logout`, `LinkWallet`, `Unlink`, `Prune`, `IdentityOf`, `AddressOf`, `LinkOf`, `SessionOf`, `VerifyWithModulus` |
| Poll and guestbook v2 | `…/poll/v2`, `…/guestbook/v2` | The v1 apps on `totient/v2`, with sanitized pages and events |
| Gas probe | `gno.land/r/nym-totient000/totient/probe` | One RSA-2048 verify per call, to measure gas on onyx-1 |
| Web app | `web/` | Next.js: landing, Google sign-in (openid scope only), poll, wallet link, Attack Lab, Trust and Gas pages, relayer API. See [web/README.md](web/README.md) |

## The rules, and where each is enforced

Every rule fails with its own error, and the error names the rule number. Each one has a test that trips it, and mutation checks confirm that deleting the check makes a test fail.

| # | Rule | Enforced in |
| --- | --- | --- |
| 1 | Token at most 2048 bytes, exactly three segments | `jwt.Parse` |
| 2 | Canonical base64url only: one accepted encoding per byte string | `jwt` (b64.gno) |
| 3 | Header: `alg` is RS256, `kid` is a non-empty string, `typ` is JWT if present, no key-fetching or extension fields (`jku`, `jwk`, `x5u`, `x5c`, `crit`, `zip` and others) | `jwt.Parse` |
| 4 | Strict JSON: no duplicate keys, bounded depth, valid UTF-8, no lone surrogates | `jwt` (json.gno) |
| 5 | `kid` must name an active key in the registry | `keys.Lookup` |
| 6 | Modulus exactly 2048 bits and odd; exponent fixed at 65537 | `rs256.CheckModulus` |
| 7 | Signature exactly 256 bytes | `rs256.Verify` |
| 8 | Signature less than the modulus | `rs256.Verify` |
| 9 | `sig^e mod n` equals the full expected PKCS#1 v1.5 block, compared byte for byte; the padding is never parsed | `rs256.Verify` |
| 10 | Issuer is `accounts.google.com` or `https://accounts.google.com` | `jwt.CheckClaims` |
| 11 | `aud` and `azp` are Totient's client ID | `jwt.CheckClaims` |
| 12 | `exp` and `iat` are integers; not expired, not issued in the future, lifetime at most one hour | `jwt.CheckClaims` |
| 13 | `sub` is a string of 1 to 255 bytes | `jwt.CheckClaims` |
| 14 | `nonce` equals H(chain ID, login realm, session key, session expiry) | `jwt.CheckClaims` |
| 15 | Session ends within the next hour and not after the token | `v1.Login` |
| 16 | Each token logs in once (used nonces are kept until the token expires) | `v1.Login` |
| 17 | Identity = H(issuer, client ID, sub), stable; sub itself is public in the login tx | `jwt.Identity` |
| 18 | Actions: live session, next sequence number, ed25519 over (chain, login realm, calling realm, action, seq) | `v1.Authorize` |
| 19 | A key is usable only with threshold approvals, after its public delay, and while not vetoed, revoked or expired | `keys` |
| 20 | Attester set and threshold changes are admin-only: 1 to 9 distinct attesters | `keys.SetAttesters` |

Because rule 9 compares the whole block instead of parsing it, the Bleichenbacher-2006 forgery family (garbage after the hash, short or BER-encoded padding, a missing NULL) has nothing to exploit. The verifier passes all 259 Wycheproof RSA PKCS#1 v1.5 SHA-256 2048-bit cases.

## Threat model

| Attacker | What they try | Why it fails |
| --- | --- | --- |
| Forger | Craft a token without Google's key: bad padding, `alg: none`, a signature above the modulus, duplicate claims, non-canonical base64 | Rules 1-9. Each attack is live in the Attack Lab, and anyone can run it on chain |
| Token thief | Use a captured ID token | The nonce binds it to the victim's session key (rule 14), and it logs in once (rule 16) |
| Front-runner | Copy a pending `Login` transaction | They can only open the session for the victim's key, which they do not hold |
| Relayer | Change a vote or spend a signature elsewhere | The session key signs the action, the calling realm and the sequence (rule 18). A relayer can refuse to send, but cannot alter |
| Cross-context replay | Reuse a token or signature on another chain, another login realm or another importing realm | The chain, the realm and the calling realm are all inside the signed bytes (rules 14 and 18) |
| Key registry abuse | Register a fake "Google" key | Threshold of attesters, 24 h public delay with veto, revocation and 30-day expiry (rules 19-20). v2: 2 of 3 fresh keys, 48 h notice for attester or admin changes, emergency pause |
| Session-key thief | Use a session key taken from the browser (for example by XSS) | It expires within an hour, and the key is non-extractable in the browser. In v2 a session can't link a wallet: that needs a fresh Google sign-in made for that wallet |
| Lab misuse | Use an Attack Lab token to log in | The lab's key is never registered, so its tokens fail rule 5 at `Login` |

### Trust model

The chain cannot fetch Google's key set (JWKS) by itself, so attesters post the keys. That is the one trusted step. Everything after it is checked on chain by code anyone can read. The v1 registry's attester set is the deployer alone; `keys/v2` starts at 2 of 3 fresh keys, and the exposed hackathon deployer key is refused in every role. The `/trust` page in the web app shows the registry's live state from `keys.JSON()`, along with the known limits and roadmap.

### Honest limits

- An identity is something realms check. It is not a chain account. Users without a wallet go through a relayer for gas.
- The Google `sub` is inside the token, and the token is public in the login transaction. Google uses the same `sub` for every app, so identities are pseudonymous, not anonymous. The app asks for the `openid` scope only, so no email, name or photo is ever in the token. Hiding `sub` needs a zero-knowledge proof of the token (as zkLogin and Keyless do), which is on the roadmap.
- If enough attesters collude, they can register a forged key. The quorum, the public delay, vetoes and expiry limit the damage.
- One identity per Google account is not proof of personhood.

## Gas

Measured on a gno v1.8.1-rc.1 node, the version onyx-1 runs, by `tools/run_flow_integration.py`:

| Transaction | Gas used |
| --- | --- |
| `v1.Login` (parse, RS256, claims, nonce, replay check, session) | 25,432,667 |
| `poll.Vote` (ed25519 session signature, one vote per account) | 10,027,676 |
| `guestbook.Sign` (example importer) | 9,066,526 |
| `lab.TryAttack` (one attack, recorded) | 19.7M to 22.6M |
| `keys.ProposeKey` | 10,640,817 |

v1 and v2 side by side, measured by the end-to-end test (`E2E_GAS=<file> E2E_VERSION=v2 scripts/web-e2e.sh`) on a local node of the same gno version:

| Transaction | v1 | v2 |
| --- | --- | --- |
| Login | 22,377,847 | 24,308,233 (adds events, expiry index and pruning) |
| Vote | 10,016,598 | 10,292,887 |
| Guestbook Sign | 9,077,500 | 10,232,292 |
| Link a wallet | 8,278,212 (`LinkAddress`, session signature) | 25,364,988 (`LinkWallet`, a full RS256 check) |
| Logout | none | 9,527,705 |

On onyx-1 itself (2026-12-09), the gas probe verified a real RS256 signature for **5,105,715 gas**, about 0.17% of a 3-billion-gas block, within 31 gas of the local estimate:

| Step on onyx-1 | Gas used | Local estimate |
| --- | --- | --- |
| addpkg `p/nym-totient000/rs256` (block 1733620) | 11,854,675 | 9,259,700 |
| `ProbeRS256`: verify a real RS256 signature | 5,105,715 | 5,105,746 |
| `ProbeTampered`: one byte changed, rejected | 4,409,820 | 4,409,882 |
| `poll.Vote` from a real Google sign-in (block 1762995) | 10,016,633 | 10,016,598 |
| addpkg `r/nym-totient000/totient/keys/v2` (block 1763396) | 34,363,916 | |
| `keys/v2.ProposeKey`: first approval, then second (blocks 1763577, 1763594) | 11,860,838 / 14,378,695 | |
| addpkg `totient/v2`, `poll/v2`, `guestbook/v2` (blocks 1764108, 1764146, 1764159) | 27,988,897 / 15,079,296 / 13,542,193 | |

## How it compares

| Approach | What proves the user | On-chain trust | Privacy | Needs |
| --- | --- | --- | --- | --- |
| **Totient** | Google's RS256 signature on an ID token, checked in a Gno realm | 2 of 3 attesters post Google's keys, with a 24 h public delay | Pseudonymous (`sub` is public) | A Google account; no wallet |
| ZK OAuth (Sui zkLogin, Aptos Keyless) | A zero-knowledge proof about the ID token | Validators or governance publish the provider's keys | `sub` hidden behind a salt | A prover service and a circuit |
| Email DKIM proofs | A mail server's DKIM RSA signature on an email | DNS-published DKIM keys, posted on chain | The email domain or address is revealed | An email sent from the account |
| Passkeys (WebAuthn) | A device's P-256 signature | None beyond the chain | No link to a real-world account | A passkey per device; no recovery through Google |

Google's sign-in keys rotate about weekly and are published only over HTTPS, not in DNS, so some party has to attest them on chain. Totient makes that step a public, delayed, vetoable 2-of-3 process, and checks everything else on chain.

## Try it locally with your own Google account

`./scripts/local-demo.sh` starts a local gno.land node with every realm, registers Google's current keys with the 24-hour delay set to 0 (in that local copy only), and serves the app at http://localhost:3000. Sign in at `/app` and vote at `/poll`. It needs a gno checkout (`GNOROOT`) with `gnodev` built, and `http://localhost:3000/app` in the OAuth client's redirect URIs. onyx-1 is not touched.

## Run the tests

You need a `gno` CLI built from gno v1.8.1-rc.1 (see [docs/DEPLOY.md](docs/DEPLOY.md)), Python 3 with `cryptography`, and Node 22.

```bash
# Gno unit tests: every package and realm (gnowork.toml resolves the chain paths)
for d in gno/p/nym-totient000/* gno/r/nym-totient000/totient/* gno/r/nym-totient000/totient/*/v2; do (cd "$d" && gno test .); done

# Differential fuzzing of the deployed JWT parsers against Go's own decoders
FUZZTIME=5m tools/fuzz/run.sh

# Is every Google key registered and current in keys/v2? (exits 1 if not)
cd web && node scripts/keeper.mjs; cd ..

# Full flow on a real in-memory gno.land node: deploy all, login, replay refused,
# vote, reused signature refused, Attack Lab, guestbook (needs a gno checkout)
python3 tools/run_flow_integration.py ~/src/gno

# Web app: types, lint, format, unit tests
cd web && npm ci && npm run check

# Web end to end: gnodev + the built app + the relayer, against a local test key
./scripts/web-e2e.sh                 # v1 realms
E2E_VERSION=v2 ./scripts/web-e2e.sh  # v2 realms
```

Fixtures are generated, never hand-edited: `tools/gen_rs256_tests.py` (Wycheproof and own-key forgeries), `tools/gen_jwt_tests.py`, `tools/gen_v1_tests.py` and `tools/gen_v2_tests.py` (login, poll and guestbook), `tools/gen_lab.py` (Attack Lab) and `tools/gen_web_vectors.py` (cross-checks the TypeScript encoders against the Gno ones).

## Repository layout

| Path | Holds |
| --- | --- |
| `gno/p/nym-totient000/` | Stateless packages: RS256 verifier, JWT parser |
| `gno/r/nym-totient000/totient/` | Realms: key registry, login (v1), poll, Attack Lab, guestbook, probe |
| `web/` | Next.js app and relayer API |
| `docs/` | [Integration guide](docs/INTEGRATE.md), [deploy guide](docs/DEPLOY.md) |
| `tools/` | Fixture generators, the chain flow runner, the JWKS-to-hex helper |
| `scripts/` | onyx-1 deploy scripts, the gas probe, the web end-to-end runner |
| `testdata/` | Wycheproof vectors and Google's published keys |
| `tests/integration/` | Real-node tests in gno's txtar format |

Testnet demo. Not affiliated with Google.

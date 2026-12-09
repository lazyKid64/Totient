# Totient

Google sign-in verified on chain for Gno.land. Realms check RS256 JWTs with native `crypto/modexp`: no wallet, no seed phrase. Built for the Gnome Tavern Hackathon on the onyx-1 testnet.

> Status: Day 6 of 8. Verifier, JWT parser, key registry, login realm (with wallet link), demo poll, Attack Lab and the web app (sign-in, voting, lab, trust and gas pages, relayer) are built and tested end to end. Deploy scripts for onyx-1 are tested on a local node.

## What works today

| Piece | Path | State |
| --- | --- | --- |
| RS256 verifier | `gno.land/p/nym-totient000/rs256` | Done: 259/259 Wycheproof cases, own-key forgeries, mutation-checked |
| Strict JWT parser | `gno.land/p/nym-totient000/jwt` | Done: canonical base64url, strict JSON, header and claim rules; 56 signed attack and edge-case tokens |
| Gas probe realm | `gno.land/r/nym-totient000/totient/probe` | Live on onyx-1: one on-chain RSA-2048 verify per call |
| Key registry | `gno.land/r/nym-totient000/totient/keys` | Done: attesters, threshold, 24 h public delay, veto, revoke, 30-day expiry |
| Login realm | `gno.land/r/nym-totient000/totient/v1` | Done: verifies the token, binds the nonce to chain, realm, session key and expiry, refuses replays, opens sessions; `Authorize` checks ed25519 session signatures; `LinkAddress` optionally links a wallet |
| Demo poll | `gno.land/r/nym-totient000/totient/poll` | Done: one vote per Google account, signed by the session key |
| Attack Lab | `gno.land/r/nym-totient000/totient/lab` | Done: 15 attacks plus an honest control, each run through the login realm's own `Verify` and recorded on chain |
| Web app | `web/` | Done: Google sign-in (openid scope only), session key, voting, wallet link, Attack Lab, Trust and Gas pages, relayer; see [web/README.md](web/README.md) |

Measured on a local gno v1.8.1-rc.1 node (the version onyx-1 runs): one full RS256 verification transaction uses **5.1 million gas**, about 0.17% of a 3-billion-gas block.

## How the verifier works

`rs256.Verify(n, message, sig)` accepts only 2048-bit keys with exponent 65537 and is **encode-then-compare**: it builds the exact expected PKCS#1 v1.5 block for SHA-256 and compares all 256 bytes with `sig^65537 mod n`. The padding is never parsed, which rules out the Bleichenbacher-2006 forgery family (garbage after the hash, short or BER padding, missing NULL). Signatures must be exactly 256 bytes and less than the modulus.

## Run the tests

```bash
# gno CLI built from gno v1.8.1-rc.1 (see docs/DEPLOY.md)
cd gno/p/nym-totient000/rs256 && gno test -v .
cd gno/r/nym-totient000/totient/probe && gno test -v .
```

Test tables are generated from `testdata/` by `tools/gen_rs256_tests.py`. The end-to-end chain test is `tests/integration/day1_probe.txtar` (instructions in `tools/gen_integration.py`).

## Deploy to onyx-1

See [docs/DEPLOY.md](docs/DEPLOY.md).

## Repository layout

| Path | Holds |
| --- | --- |
| `gno/p/nym-totient000/` | Stateless packages: RS256 verifier, JWT parser |
| `gno/r/nym-totient000/totient/` | Realms: key registry, login (v1), poll, Attack Lab, probe |
| `web/` | Next.js app: sign-in page and relayer API |
| `tools/`, `scripts/` | Test generators, integration and end-to-end runners, deploy scripts |
| `testdata/` | Wycheproof vectors and Google's published keys |
| `tests/integration/` | Real-node tests in gno's txtar format |
| `tools/` | Generators for test tables |
| `scripts/` | onyx-1 deploy and probe scripts |

## On-chain proof (onyx-1, 2026-12-09)

| Step | Gas used | Local node estimate |
| --- | --- | --- |
| addpkg `p/nym-totient000/rs256` (block 1733620) | 11,854,675 | 9,259,700 |
| `ProbeRS256`: verify a real RS256 signature | 5,105,715 | 5,105,746 |
| `ProbeTampered`: same signature, one byte changed, rejected | 4,409,820 | 4,409,882 |

A full RS256 verification on chain costs about 5.1M gas, against a 30M budget for a whole login.

## Full flow on a local node (gno v1.8.1-rc.1)

`python3 tools/run_flow_integration.py` deploys every package on a real in-memory gno.land node, registers a test key, logs in with a signed ID token, votes with the session key, and checks that a replayed token and a reused vote signature are refused.

| Transaction | Gas used |
| --- | --- |
| `v1.Login` (parse, RS256 verify, claims, nonce, session) | 25,432,667 |
| `poll.Vote` (ed25519 session signature, one vote per account) | 10,027,676 |
| `lab.TryAttack` (one attack, recorded) | 19.7M to 22.6M |
| `keys.ProposeKey` | 10,640,817 |

# Totient

Google sign-in verified on chain for Gno.land. Realms check RS256 JWTs with native `crypto/modexp`: no wallet, no seed phrase. Built for the Gnome Tavern Hackathon on the onyx-1 testnet.

> Status: Day 2 of 8. The RSA-2048 verifier and the strict JWT parser are done and tested; sessions, key registry and web app follow.

## What works today

| Piece | Path | State |
| --- | --- | --- |
| RS256 verifier | `gno.land/p/nym-totient000/rs256` | Done: 259/259 Wycheproof cases, own-key forgeries, mutation-checked |
| Strict JWT parser | `gno.land/p/nym-totient000/jwt` | Done: canonical base64url, strict JSON, header and claim rules; 56 signed attack and edge-case tokens |
| Gas probe realm | `gno.land/r/nym-totient000/totient/probe` | Done: one on-chain RSA-2048 verify per call |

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
| `gno/p/nym-totient000/` | Stateless packages (RS256 now; JWT parser next) |
| `gno/r/nym-totient000/totient/` | Realms (probe now; login, key registry and poll next) |
| `testdata/` | Wycheproof vectors and Google's published keys |
| `tests/integration/` | Real-node tests in gno's txtar format |
| `tools/` | Generators for test tables |
| `scripts/` | onyx-1 deploy and probe scripts |

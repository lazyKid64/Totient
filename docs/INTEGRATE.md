# Integrate Totient into your realm

Totient tells your realm **which Google account** is acting, checked on chain. Your realm never sees an ID token, an email or a name. It gets one stable string per Google account (the *identity*) and can trust it, because the login realm verified the RS256 signature, the nonce, the audience, the expiry and every other rule before it handed that identity out.

> **Today the Google sign-in runs on the Totient website.** Totient's Google client ID only accepts sign-ins from its own site, so users sign in there and your realm trusts the identity on chain. A shared sign-in widget for other sites is on the roadmap. Identities are tied to that one client ID.

There are two ways to ask. Use one or both.

| Path | The user needs | Your realm calls | Who pays gas |
| --- | --- | --- | --- |
| Session key | A Google sign-in, nothing else | `totient.Authorize(...)` | A relayer (or the user) |
| Linked wallet | A wallet linked with `LinkWallet` (lasts 90 days) | `totient.IdentityOf(caller)` | The wallet |

The example realm [`gno/r/nym-totient000/totient/guestbook/v2`](../gno/r/nym-totient000/totient/guestbook/v2/guestbook.gno) uses both paths in about 60 lines. Its tests ([`guestbook_test.gno`](../gno/r/nym-totient000/totient/guestbook/v2/guestbook_test.gno)) cover signing, replay, a signature meant for another realm, and the wallet path.

## 1. Import the login realm

```go
import totient "gno.land/r/nym-totient000/totient/v2"
```

## 2. Session key path (no wallet)

The user's browser holds an ed25519 *session key*. At sign-in its public half was bound into the Google token's nonce, so `Login` opened a session for that key and that Google account only, for at most an hour.

To act, the browser signs an action string you define, and anyone submits the call. Your realm passes it to `Authorize`:

```go
// SignAction is the action string the session key signs.
func SignAction(message string) string { return "guestbook:" + message }

func Sign(cur realm, message, sessionPubHex string, seq int64, sigHex string) string {
	message = mustText(message) // validate first; a panic later reverts everything anyway
	id := totient.Authorize(cross(cur), sessionPubHex, SignAction(message), seq, sigHex)
	entries.Set(id, message)
	return id
}
```

`Authorize` returns the identity or panics. It checks that:

- the session exists and has not expired;
- `seq` is the session's next sequence number (then moves it on, so each signature works once);
- the signature covers this exact message:

```
field("totient/v2/action") | field(chainID) | field(loginRealm)
  | field(callerRealm) | field(action) | field(u64be(seq))
```

Each `field` is a 2-byte big-endian length followed by the bytes. `callerRealm` is **your realm's package path**, taken from the call frame. It is not an argument. A signature made for your realm cannot be spent in any other realm, nor on another chain, nor by calling `Authorize` directly. `totient.ActionMessage(...)` returns these bytes, so you can check your client against the chain.

Rules for your action strings:

- Put every argument that matters into the action, as the guestbook does with the message and the poll does with `vote:<poll>:<option>`. Anything left out of the action can be changed by whoever submits the transaction.
- Use a prefix that names your realm. Actions starting with `totient:` are reserved, and `Authorize` refuses them.
- Keep them to 1 to 512 bytes.

**Client side.** Read the next sequence number with `SessionOf(pub)`, build the message and sign it. In TypeScript, as the web app does ([`web/src/lib/encoding.ts`](../web/src/lib/encoding.ts)):

```ts
import { ed25519 } from "@noble/curves/ed25519.js";
const msg = actionMessage(chainId, "gno.land/r/nym-totient000/totient/v2",
  "gno.land/r/you/yourrealm", "guestbook:hello", seq);
const sigHex = toHex(ed25519.sign(msg, sessionSecretKey));
```

Then submit `Sign(message, pub, seq, sigHex)` with `gnokey maketx call`, Adena, or a relayer that pays gas, as the web app's `/api/vote` does. The relayer cannot change what was signed. At most it can refuse to send it.

**Today's limit:** the Google sign-in runs only on Totient's own site, because its Google client ID accepts only that address, and the session key stays in that site's storage. Your realm can trust a Totient identity now. Your own website cannot yet open a Totient sign-in or ask that key to sign.

## 3. Linked wallet path

A user who also has a wallet can link it. In the web app this is the "Link Adena wallet" button. The wallet itself calls `LinkWallet` with a fresh Google token whose nonce names that wallet, so a link needs both the wallet and a fresh Google sign-in; a session key alone cannot link anything. Links last 90 days. After that, your realm can map any direct caller to their Google account:

```go
func SignWithWallet(cur realm, message string) string {
	id, ok := totient.IdentityOf(cur.Previous().Address())
	if !ok {
		panic("guestbook: this wallet is not linked to a Google identity")
	}
	entries.Set(id, mustText(message))
	return id
}
```

A new link replaces the old one on both sides, so one Google account maps to at most one wallet and the other way round. `AddressOf(identity)` gives the reverse lookup, for example to pay a reward to the wallet behind an identity.

## 4. Read-only helpers

| Function | Returns |
| --- | --- |
| `SessionOf(pubHex)` | identity, expiry, next sequence, ok |
| `IdentityOf(addr)` / `AddressOf(id)` | the wallet link, if any |
| `ActionMessage(chainID, loginRealm, callerRealm, action, seq)` | the exact bytes to sign |
| `VerifyWithModulus(token, modulus, chainID, loginRealm, sessionPub, sessionExpiry, now)` | stateless check of a token against a given key (used by the Attack Lab) |

## 5. What an identity is, and is not

- It is `sha256(field("totient/v1/id") | field(issuer) | field(clientID) | field(sub))` in hex. It is stable for one Google account and Totient's client ID, and reveals nothing about the account.
- It proves "one Google account". It does not prove one human, since a person can own several Google accounts. Use it for sign-in, one-per-account limits and reputation, not for sybil-proof voting with money at stake.
- Trust comes from the key registry (`totient/keys/v2`). Google's keys are added after a public delay (24 h on the `onyx-1` registry, 3 h in the mainnet build), can be vetoed by attesters, and expire. Read the [trust page](https://github.com/lazyKid64/Totient#trust-model) for the full model.

## 6. Moving from v1

The sections above describe `r/nym-totient000/totient/v2`. It keeps v1's identities and the same `Authorize` shape. What changed since v1:

- **Import path:** `gno.land/r/nym-totient000/totient/v2`. It trusts `totient/keys/v2` (2 of 3 attesters, 48-hour governance delay, emergency pause).
- **Action tag:** sign `field("totient/v2/action") | …`, otherwise the same bytes as above. `v2.ActionMessage(...)` returns them.
- **Linking a wallet:** `LinkWallet(token, sessionPubHex, sessionExpiry)` must be sent by the wallet itself, with a fresh Google token whose nonce was made for the realm string `gno.land/r/nym-totient000/totient/v2#link:<wallet>`. A session key alone can no longer link a wallet. It does not open a session. Links last 90 days; the wallet calls `Unlink` to remove its link, and `LinkOf(identity)` reads it.
- **Expiry-aware reads:** `IdentityOf(wallet)` and `AddressOf(identity)` return empty once a link expires. `SessionOf(pub)` returns a session's identity, expiry and next sequence number.
- **Ending a session:** `Logout(sessionPubHex, seq, sigHex)`, signed like any action with the action string `totient:logout`, ends a session before it expires.
- **Testing:** `VerifyWithModulus(token, modulus, chainID, loginRealm, sessionPub, sessionExpiry, now)` runs every login rule against a modulus you supply and returns why a token fails. It changes nothing and is not an authentication API.
- **Events:** every change emits a chain event (`Login`, `Authorize`, `Logout`, `WalletLinked`, `WalletUnlinked`), so indexers need no polling.

`guestbook/v2` is the reference importer. `tools/gen_v2_tests.py` makes its fixtures.

## 7. Test your realm

Copy the guestbook test. It registers a test RSA key in `keys/v2`, logs in with tokens signed by that key, and signs actions for your realm. `tools/gen_v2_tests.py` shows how to make the fixtures (real RS256 tokens and ed25519 signatures). Set the test time with `testing.SetContext` and remember that `gno test` runs on chain ID `dev`, so fixtures must be signed for `dev`.

```bash
cd gno/r/nym-totient000/totient/guestbook/v2 && gno test -v .
```

Measured on a gno v1.8.1-rc.1 node: `guestbook.Sign` uses about **9.1M gas**, and `poll.Vote` about **10.0M**. Most of that is the ed25519 check and storage, and the RSA work happened once, at login.

# Totient web app

The sign-in page and relayer for Totient. A user signs in with Google; the
browser makes a one-time ed25519 session key and asks Google for an ID token
whose nonce names that key. The relayer submits the token to the login realm,
which verifies Google's RS256 signature on chain and opens the session.

- **Privacy:** the app asks Google for the `openid` scope only, so the token
  holds no email, name or photo. The on-chain identity is a hash of issuer,
  client ID and Google's opaque account number.
- **Keys:** the session key's private half stays in the tab (`sessionStorage`).
  The relayer's mnemonic is a server-only secret (`RELAYER_MNEMONIC`).
- **Relayer safety:** before paying gas it checks the token against Google's
  keys, the nonce binding, the session window, the key's status on chain and
  whether the session key is already in use. Calls are rate-limited per IP and
  sent one at a time so the account sequence never collides.

## Pages and API

| Route | What it does |
| --- | --- |
| `/` | Landing page: how it works, the checks, the attacks, the trust model |
| `/app` | Google sign-in, every rule the realm checked with its value, what the chain knows about you, attack buttons, optional Adena wallet link |
| `/poll` | Demo poll: vote with the session key, see the exact bytes it signed, live results |
| `/guestbook`, `GET/POST /api/guestbook` | Example importer realm: sign with the session key or a linked wallet |
| `/features` | Every feature, each linked to where it can be seen working |
| `POST /api/break` | "Try to break it": replay your token, reuse a vote signature, or spend it in another realm; the chain's refusal is shown |
| `GET /api/me`, `GET /api/relayer` | Everything the chain holds about a session's identity; the relayer's address and balance |
| `POST /api/login` | Relayer: prechecks the token, then calls `v1.Login` |
| `POST /api/vote` | Relayer: checks session, sequence, signature, poll state and double votes, then calls `poll.Vote` |
| `GET /api/session?pub=` | Reads a session from the login realm |
| `GET /api/polls` | Reads every poll from the poll realm |
| `/lab`, `GET/POST /api/lab` | Attack Lab: read results; run one attack on chain through the relayer |
| `/trust`, `GET /api/keys` | Key registry: keys, attesters, log |
| `/gas` | Measured gas and honest limits |

## Run locally

```bash
npm install
cp .env.example .env.local   # then set RELAYER_MNEMONIC
npm run dev                  # http://localhost:3000
```

Google Cloud Console → APIs & Services → Credentials → the OAuth client →
**Authorized redirect URIs** must list `http://localhost:3000/app` and the
deployed `https://<host>/app`.

## Checks

```bash
npm run check                # types, lint, format, unit tests
../scripts/web-e2e.sh        # web app + relayer against a local gnodev node
```

The unit tests pin the nonce, action-message and identity encoders to vectors
from `tools/gen_web_vectors.py`, the same encoding the Gno tests use. The
end-to-end test starts gnodev with all five packages, registers a test key,
signs in through `/api/login`, reads the session back and checks that a replay
is refused.

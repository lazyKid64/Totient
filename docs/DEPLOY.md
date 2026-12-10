# Deploying to onyx-1

Deploys run on your own computer with your own key. The seed phrase never leaves gnokey.

## 1. Install gnokey at onyx-1's version

Needs Go 1.25 or newer ([go.dev/dl](https://go.dev/dl/)).

```bash
git clone --depth 1 --branch v1.8.1-rc.1 https://github.com/gnolang/gno.git
cd gno && go install ./gno.land/cmd/gnokey ./gnovm/cmd/gno
gnokey --help   # check it runs
```

## 2. Add the deployer key (once)

```bash
gnokey add deployer --recover
```

It asks for the deployer seed phrase (the account `g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr`, which owns the `nym-totient000` namespace) and a password to protect it locally. Check with `gnokey list`.

## 3. Deploy the core and start the key clock

```bash
./scripts/deploy-core.sh deployer
```

Deploys `p/nym-totient000/rs256` (if missing), `p/nym-totient000/jwt` and `r/nym-totient000/totient/keys`, waiting for onyx-1's approvals oracle after each (new packages park as *inert* until it enables them, usually within minutes). Then it reads Google's current signing keys (`tools/jwkshex`, which needs Go) and proposes each one. A key becomes usable **24 hours** after it is proposed, so run this at least a day before a demo.

## 4. Deploy the app realms

```bash
./scripts/deploy-app.sh deployer
```

Deploys the login realm `r/nym-totient000/totient/v1`, the demo poll, the Attack Lab and the example guestbook from [INTEGRATE.md](INTEGRATE.md), then opens the first demo poll.

Both scripts upload only the package sources (test files stay local), skip whatever is already live, and retry a transaction if the node briefly reports a stale account sequence. gnokey asks for your key's password once per transaction. Both were run end to end against a local gnodev node with a test key before use.

## 5. Deploy v2

Create four new keys on your own machine with `gnokey add` (an admin and three attesters) and fund two attesters. The exposed hackathon deployer address is refused in every role. Then:

```bash
ADMIN=g1... ATTESTERS=g1a,g1b,g1c ATT_KEYS="attester1 attester2" ./scripts/deploy-keys-v2.sh deployer
./scripts/deploy-v2.sh deployer
```

The first deploys `totient/keys/v2` with your addresses and has two attesters approve every current Google key, which starts each key's 24-hour public delay. The second deploys `totient/v2`, `poll/v2` and `guestbook/v2` and opens the first v2 poll. After the delay, set `NEXT_PUBLIC_TOTIENT_VERSION=v2` for the web app. `node web/scripts/keeper.mjs` (also run every 6 hours by GitHub Actions) reports when a key needs proposing or renewing.

## The Day-1 probe

`./scripts/day1-probe.sh deployer` deploys `rs256` and a probe realm, then calls `ProbeRS256` (must return `ok`) and `ProbeTampered` (must return `rejected: …`). It ran on onyx-1 on 2026-12-09: 5,105,715 gas for a real RS256 verification.

Network: chain-id `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`. Testnet tokens: [faucet.gno.land](https://faucet.gno.land).

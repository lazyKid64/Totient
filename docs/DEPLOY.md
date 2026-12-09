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

## 3. Run the Day-1 probe

From the root of this repo:

```bash
./scripts/day1-probe.sh deployer
```

The script deploys `p/nym-totient000/rs256`, waits for onyx-1's approvals oracle to enable it, deploys the probe realm the same way, then calls `ProbeRS256` (must return `ok`) and `ProbeTampered` (must return `rejected: …`). New packages park as *inert* until the oracle enables them, usually within minutes. It ends by printing the gas each call used.

Network: chain-id `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`. Testnet tokens: [faucet.gno.land](https://faucet.gno.land).

#!/usr/bin/env bash
# Deploys the standalone Totient Account escrow realm (totient/account).
# Leaves existing totient/v2 realms completely untouched.
#
# Usage:
#   ./scripts/deploy-account.sh <payer gnokey name>
#   CHAIN=gnoland-1 REMOTE=https://rpc.gno.land:443 ./scripts/deploy-account.sh <payer>
set -euo pipefail
cd "$(dirname "$0")/.."

KEY="${1:?usage: $0 <gnokey key name>}"
CHAIN="${CHAIN:-onyx-1}"
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
NS="nym-totient000"
PKG="gno.land/r/$NS/totient/account"
DIR="gno/r/$NS/totient/account"
ADD_FEE="${ADD_FEE:-150000ugnot}" ADD_GAS="${ADD_GAS:-100000000}"

stage="$(mktemp -d)"
cp "$DIR"/gnomod.toml "$stage"/
for f in "$DIR"/*.gno; do
	case "$f" in *_test.gno) ;; *) cp "$f" "$stage"/ ;; esac
done

echo "== deploying $PKG to $CHAIN ($REMOTE)"
gnokey maketx addpkg -pkgpath "$PKG" -pkgdir "$stage" \
	-gas-fee "$ADD_FEE" -gas-wanted "$ADD_GAS" -max-deposit 100000000ugnot \
	-broadcast -chainid "$CHAIN" -remote "$REMOTE" "$KEY"
rm -rf "$stage"
echo "Done. Set NEXT_PUBLIC_ACCOUNT_REALM=$PKG in Vercel once GPAS/activation completes."

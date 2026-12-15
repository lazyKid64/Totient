#!/usr/bin/env bash
# Deploys ONLY Totient's production v2 stack (+ Attack Lab) to Gno.land mainnet
# (gnoland-1) without spending storage deposit on legacy v1 realms:
#
#   1. p/nym-totient000/rs256
#   2. p/nym-totient000/jwt
#   3. r/nym-totient000/totient/keys/v2   (via deploy-keys-v2.sh)
#   4. r/nym-totient000/totient/v2        (via deploy-v2.sh)
#   5. r/nym-totient000/totient/poll/v2
#   6. r/nym-totient000/totient/guestbook/v2
#   7. r/nym-totient000/totient/lab
#
# Usage:
#   ADMIN=g1... ATTESTERS=g1a,g1b,g1c ATT_KEYS="att1 att2" \
#     ./scripts/deploy-mainnet.sh <payer gnokey name>
#
# Use fresh hardware/offline addresses for ADMIN and ATTESTERS (not the exposed
# hackathon deployer address). Defaults to CHAIN=gnoland-1 and https://rpc.gno.land:443.
set -euo pipefail
cd "$(dirname "$0")/.."

PAYER="${1:?usage: ADMIN=... ATTESTERS=a,b,c ATT_KEYS=\"k1 k2\" $0 <payer key name>}"
: "${ADMIN:?set ADMIN to a fresh admin address}"
: "${ATTESTERS:?set ATTESTERS to 3 comma-separated attester addresses}"
: "${ATT_KEYS:?set ATT_KEYS to the gnokey names of 2 attesters on this machine}"

export CHAIN="${CHAIN:-gnoland-1}"
export REMOTE="${REMOTE:-https://rpc.gno.land:443}"
NS="nym-totient000"
ADD_FEE="${ADD_FEE:-150000ugnot}" ADD_GAS="${ADD_GAS:-100000000}"

gk() {
	if [ -n "${GNOKEY_TEST_PASSWORD:-}" ]; then
		printf '%s\n' "$GNOKEY_TEST_PASSWORD" | gnokey "$@"
	else
		gnokey "$@"
	fi
}

status() {
	gnokey query vm/qpkgmeta_json -data "$1" -remote "$REMOTE" 2>/dev/null |
		sed -n 's/.*"status":"\([a-z]*\)".*/\1/p'
}

deploy_pkg() {
	local path="$1" dir="$2" st stage
	st="$(status "$path")"
	if [ -z "$st" ] && gnokey query vm/qfile -data "$path" -remote "$REMOTE" 2>/dev/null | grep -q '\.gno'; then
		st="live"
	fi
	if [ "$st" = "live" ]; then
		echo "== $path is already live on $CHAIN"
		return 0
	fi
	if [ "$st" != "inert" ]; then
		echo "== deploying $path to $CHAIN"
		stage="$(mktemp -d)"
		cp "$dir"/gnomod.toml "$stage"/
		for f in "$dir"/*.gno; do
			case "$f" in *_test.gno) ;; *) cp "$f" "$stage"/ ;; esac
		done
		gk maketx addpkg -pkgpath "$path" -pkgdir "$stage" \
			-gas-fee "$ADD_FEE" -gas-wanted "$ADD_GAS" -max-deposit 100000000ugnot \
			-broadcast -chainid "$CHAIN" -remote "$REMOTE" ${GNOKEY_TEST_PASSWORD:+-insecure-password-stdin} "$PAYER"
		rm -rf "$stage"
	fi
	echo "== waiting for $path to become live on $CHAIN..."
	for _ in $(seq 1 60); do
		[ "$(status "$path")" = "live" ] && { echo "   live"; return 0; }
		sleep 10
	done
	echo "Timed out waiting for $path; re-run when enabled (script skips live paths)."
	exit 1
}

deploy_pkg "gno.land/p/$NS/rs256" "gno/p/$NS/rs256"
deploy_pkg "gno.land/p/$NS/jwt"   "gno/p/$NS/jwt"

CHAIN="$CHAIN" REMOTE="$REMOTE" ADMIN="$ADMIN" ATTESTERS="$ATTESTERS" ATT_KEYS="$ATT_KEYS" \
	./scripts/deploy-keys-v2.sh "$PAYER"

CHAIN="$CHAIN" REMOTE="$REMOTE" ./scripts/deploy-v2.sh "$PAYER"

deploy_pkg "gno.land/r/$NS/totient/lab" "gno/r/$NS/totient/lab"

echo ""
echo "Mainnet v2 + Attack Lab deployed cleanly on $CHAIN ($REMOTE)."
echo "Next:"
echo "  1. Wait 3 hours for Google keys in keys/v2 to become active."
echo "  2. Fund your gas relayer on $CHAIN and set Vercel env vars (NEXT_PUBLIC_CHAIN_ID=$CHAIN, NEXT_PUBLIC_RPC_URL=$REMOTE, NEXT_PUBLIC_GNOWEB_URL=https://gno.land)."
echo "  3. Add Mainnet deployment link and path to the top of your DoraHacks Details before deadline."

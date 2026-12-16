#!/usr/bin/env bash
# Deploys the standalone Totient Account escrow realm (totient/account/v2, with
# claim links) after
# deploy-keys-v2.sh and deploy-v2.sh. It leaves the other realms untouched and
# skips the deploy if the realm is already live.
#
# Usage:
#   ./scripts/deploy-account.sh <payer gnokey name>
#   CHAIN=gnoland-1 REMOTE=https://rpc.gno.land:443 ./scripts/deploy-account.sh <payer>
#
# gnokey asks for your key's password once.
set -euo pipefail
cd "$(dirname "$0")/.."

KEY="${1:?usage: $0 <gnokey key name>}"
CHAIN="${CHAIN:-onyx-1}"
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
NS="nym-totient000"
ACCT="${ACCOUNT_SUBPATH:-totient/account/v2}"
PKG="gno.land/r/$NS/$ACCT"
DIR="gno/r/$NS/$ACCT"
ADD_FEE="${ADD_FEE:-150000ugnot}" ADD_GAS="${ADD_GAS:-100000000}"

gk() {
	if [ -n "${GNOKEY_TEST_PASSWORD:-}" ]; then
		printf '%s\n' "$GNOKEY_TEST_PASSWORD" | gnokey "$@"
	else
		gnokey "$@"
	fi
}

# live: the metadata says so, or (chains without a status) the files are served.
status() {
	local s
	s="$(gnokey query vm/qpkgmeta_json -data "$1" -remote "$REMOTE" 2>/dev/null | sed -n 's/.*"status":"\([a-z]*\)".*/\1/p')"
	if [ -z "$s" ] && gnokey query vm/qfile -data "$1" -remote "$REMOTE" 2>/dev/null | grep -q '\.gno'; then s="live"; fi
	echo "$s"
}

[ "$(status gno.land/p/nt/avl/v0)" = "live" ] || { echo "The RPC node ($REMOTE) is not answering; nothing was sent."; exit 1; }
for dep in "gno.land/r/$NS/totient/keys/v2" "gno.land/r/$NS/totient/v2"; do
	[ "$(status "$dep")" = "live" ] || { echo "$dep is not live on $CHAIN: deploy it first."; exit 1; }
done

st="$(status "$PKG")"
if [ "$st" = "live" ]; then
	echo "== $PKG is already live on $CHAIN"
	exit 0
fi
if [ "$st" != "inert" ]; then
	stage="$(mktemp -d)"
	trap 'rm -rf "$stage"' EXIT
	cp "$DIR"/gnomod.toml "$stage"/
	for f in "$DIR"/*.gno; do
		case "$f" in *_test.gno) ;; *) cp "$f" "$stage"/ ;; esac
	done
	echo "== deploying $PKG to $CHAIN ($REMOTE)"
	gk maketx addpkg -pkgpath "$PKG" -pkgdir "$stage" \
		-gas-fee "$ADD_FEE" -gas-wanted "$ADD_GAS" -max-deposit 100000000ugnot \
		-broadcast -chainid "$CHAIN" -remote "$REMOTE" ${GNOKEY_TEST_PASSWORD:+-insecure-password-stdin} "$KEY"
fi
echo "== waiting for $PKG to become live (up to 10 minutes)"
for _ in $(seq 1 60); do
	if [ "$(status "$PKG")" = "live" ]; then
		echo "   live. Set NEXT_PUBLIC_ACCOUNT_REALM=$PKG in Vercel and redeploy the web app."
		exit 0
	fi
	sleep 10
done
echo "   not live after 10 minutes; run this script again later (it will not deploy twice)"
exit 1

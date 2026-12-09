#!/usr/bin/env bash
# Deploys the stable core to onyx-1 and starts the key registry's 24-hour
# clock: the JWT parser and the key registry, then proposes Google's current
# signing keys. The login realm and poll are deployed later.
#
#   ./scripts/deploy-core.sh deployer
#
# gnokey asks for your key's password once per transaction. Needs Go (for
# tools/jwkshex, which reads Google's keys) and gnokey v1.8.1-rc.1.
set -euo pipefail
cd "$(dirname "$0")/.."

KEY="${1:?usage: $0 <gnokey key name>}"
CHAIN="${CHAIN:-onyx-1}"
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
NS="nym-totient000"
JWT="gno.land/p/$NS/jwt"
KEYS="gno.land/r/$NS/totient/keys"
# onyx-1 charges about 1 ugnot per 1,000 gas; these leave headroom.
ADD_FEE="${ADD_FEE:-150000ugnot}" ADD_GAS="${ADD_GAS:-100000000}"
CALL_FEE="${CALL_FEE:-50000ugnot}" CALL_GAS="${CALL_GAS:-40000000}"
# Tests set GNOKEY_TEST_PASSWORD to feed a throwaway test key's password.
# Never set it for a real key: type your password when gnokey asks.
gk() {
	if [ -n "${GNOKEY_TEST_PASSWORD:-}" ]; then
		printf '%s\n' "$GNOKEY_TEST_PASSWORD" | gnokey "$@"
	else
		gnokey "$@"
	fi
}

# tx runs one gnokey transaction and retries it up to twice: right after a
# commit the node can still report the old account sequence, which makes the
# pre-broadcast simulation fail (nothing is charged when that happens).
tx() {
	local out
	for attempt in 1 2 3; do
		out="$(gk "$@" || true)" # the password prompt and errors go to stderr, so they stay visible
		if grep -q "^OK!" <<<"$out"; then
			grep -E "OK!|GAS USED|HEIGHT|TX HASH" <<<"$out"
			return 0
		fi
		echo "   attempt $attempt failed (see the error above)"
		sleep 6
	done
	echo "   giving up; run this script again (it skips what is done)"
	exit 1
}

status() {
	gnokey query vm/qpkgmeta_json -data "$1" -remote "$REMOTE" 2>/dev/null |
		sed -n 's/.*"status":"\([a-z]*\)".*/\1/p'
}

deploy() { # path dir
	local st stage
	st="$(status "$1")"
	if [ "$st" = "live" ]; then
		echo "== $1 is already live"
		return
	fi
	if [ "$st" != "inert" ]; then
		echo "== deploying $1"
		stage="$(mktemp -d)"
		cp "$2"/gnomod.toml "$stage"/
		for f in "$2"/*.gno; do
			case "$f" in *_test.gno) ;; *) cp "$f" "$stage"/ ;; esac
		done
		echo "   files: $(cd "$stage" && ls | tr '\n' ' ')"
		tx maketx addpkg -pkgpath "$1" -pkgdir "$stage" \
			-gas-fee "$ADD_FEE" -gas-wanted "$ADD_GAS" -max-deposit 100000000ugnot \
			-broadcast -chainid "$CHAIN" -remote "$REMOTE" ${GNOKEY_TEST_PASSWORD:+-insecure-password-stdin} "$KEY"
	fi
	echo "== waiting for the approvals oracle to enable $1 (up to 10 minutes)"
	for _ in $(seq 1 60); do
		[ "$(status "$1")" = "live" ] && { echo "   live"; return; }
		sleep 10
	done
	echo "   not live after 10 minutes; run this script again later"
	exit 1
}

key_status() {
	gnokey query vm/qeval -data "$KEYS.Status(\"$1\")" -remote "$REMOTE" 2>/dev/null | sed -n 's/^data: ("\(.*\)" string)$/\1/p'
}

deploy "gno.land/p/$NS/rs256" "gno/p/$NS/rs256"
deploy "$JWT" "gno/p/$NS/jwt"
deploy "$KEYS" "gno/r/$NS/totient/keys"

echo "== reading Google's current signing keys"
GOOGLE_KEYS="$(cd tools/jwkshex && go run .)"
while read -r kid n <&3; do
	st="$(key_status "$kid")"
	if [ "$st" != "keys: unknown kid (rule 5)" ]; then
		echo "== key $kid already registered: $st"
		continue
	fi
	echo "== proposing Google key $kid"
	tx maketx call -pkgpath "$KEYS" -func ProposeKey -args "$kid" -args "$n" \
		-gas-fee "$CALL_FEE" -gas-wanted "$CALL_GAS" \
		-broadcast -chainid "$CHAIN" -remote "$REMOTE" ${GNOKEY_TEST_PASSWORD:+-insecure-password-stdin} "$KEY"
	echo "   now: $(key_status "$kid")"
done 3<<<"$GOOGLE_KEYS"

echo
echo "== Done. Google's keys become usable 24 hours after they were proposed."

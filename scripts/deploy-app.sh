#!/usr/bin/env bash
# Deploys the app realms to onyx-1 after deploy-core.sh: the login realm (v1),
# the demo poll, the Attack Lab and the example guestbook, then opens the first demo poll.
#
#   ./scripts/deploy-app.sh deployer
#
# gnokey asks for your key's password once per transaction (4 times).
set -euo pipefail
cd "$(dirname "$0")/.."

KEY="${1:?usage: $0 <gnokey key name>}"
CHAIN="${CHAIN:-onyx-1}"
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
NS="nym-totient000"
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
POLL="gno.land/r/$NS/totient/poll"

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

for p in "gno.land/p/$NS/jwt" "gno.land/r/$NS/totient/keys"; do
	if [ "$(status "$p")" != "live" ]; then
		echo "$p is not live yet: run ./scripts/deploy-core.sh $KEY first"
		exit 1
	fi
done

deploy "gno.land/r/$NS/totient/v1" "gno/r/$NS/totient/v1"
deploy "$POLL" "gno/r/$NS/totient/poll"
deploy "gno.land/r/$NS/totient/lab" "gno/r/$NS/totient/lab"
deploy "gno.land/r/$NS/totient/guestbook" "gno/r/$NS/totient/guestbook"

count="$(gnokey query vm/qeval -data "$POLL.Count()" -remote "$REMOTE" 2>/dev/null | sed -n 's/^data: (\([0-9]*\) int)$/\1/p')"
if [ "${count:-0}" = "0" ]; then
	echo "== opening the first demo poll (14 days)"
	tx maketx call -pkgpath "$POLL" -func CreatePoll \
		-args "Which should Gno.land support next for sign-in?" -args "Apple|Microsoft|GitHub|Passkeys" -args 1209600 \
		-gas-fee "$CALL_FEE" -gas-wanted "$CALL_GAS" \
		-broadcast -chainid "$CHAIN" -remote "$REMOTE" ${GNOKEY_TEST_PASSWORD:+-insecure-password-stdin} "$KEY"
else
	echo "== $count poll(s) already open"
fi

echo
echo "== Done. Login, poll, lab and guestbook are live on $CHAIN."

#!/usr/bin/env bash
# Deploys the v2 app realms to onyx-1 after deploy-keys-v2.sh: the login realm
# (totient/v2), the demo poll (poll/v2) and the example guestbook
# (guestbook/v2), then opens the first v2 demo poll. The v1 realms stay live.
#
#   ./scripts/deploy-v2.sh deployer
#
# The key only pays for the deploys and becomes the poll's admin (who can
# only open polls, and can hand the role over with poll/v2.TransferAdmin).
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
POLL="gno.land/r/$NS/totient/poll/v2"
KEY_ADDR="$(gnokey list 2>/dev/null | sed -n "s/^[0-9]*\. $KEY (.*addr: \(g1[0-9a-z]*\).*/\1/p" | head -1)"
[ -n "$KEY_ADDR" ] || { echo "No gnokey key named '$KEY' (is GNOHOME set?)"; exit 1; }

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

# status prints live, inert or absent. A busy RPC node can time out, so it
# asks again (up to 6 times) rather than mistaking no answer for "not live".
status() {
	local s
	for _ in 1 2 3 4 5 6; do
		s="$(gnokey query vm/qpkgmeta_json -data "$1" -remote "$REMOTE" 2>/dev/null |
			sed -n 's/.*"status":"\([a-z]*\)".*/\1/p')"
		[ -n "$s" ] && { echo "$s"; return; }
		sleep 5
	done
}

rpc_ok() { # a package every chain has: if the node can't serve it, stop
	gnokey query vm/qfile -data gno.land/p/nt/avl/v0 -remote "$REMOTE" 2>/dev/null | grep -q '\.gno'
}

deploy() { # path dir
	local st stage
	if ! rpc_ok; then
		echo "== the RPC node ($REMOTE) is not answering; nothing was sent. Run this script again later."
		exit 1
	fi
	st="$(status "$1")"
	if [ -z "$st" ] && gnokey query vm/qfile -data "$1" -remote "$REMOTE" 2>/dev/null | grep -q '\.gno'; then
		st="live"
	fi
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
		if [ "$1" = "$POLL" ]; then
			# The poll's admin is the paying key, whatever address the source names.
			sed -i.bak "s/^\(\tadmin  *address = \)\"g1[0-9a-z]*\"/\1\"$KEY_ADDR\"/" "$stage"/poll.gno && rm -f "$stage"/poll.gno.bak
			grep -q "address = \"$KEY_ADDR\"" "$stage"/poll.gno || { echo "   could not set the poll admin to $KEY_ADDR"; exit 1; }
			echo "   poll admin: $KEY_ADDR"
		fi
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

# A package counts as present if its metadata says live, or, for packages
# that carry no status in their metadata, if the node serves its files.
present() {
	local st
	st="$(status "$1")"
	[ "$st" = "live" ] && return 0
	[ -z "$st" ] && gnokey query vm/qfile -data "$1" -remote "$REMOTE" 2>/dev/null | grep -q '\.gno' && return 0
	return 1
}

[ "${CHECK_DEPS:-1}" = 0 ] || for p in "gno.land/p/$NS/jwt" "gno.land/r/$NS/totient/keys/v2" gno.land/p/nt/markdown/sanitize/v0; do
	if ! present "$p"; then
		echo "$p is not live yet (status: \"$(status "$p")\"): run ./scripts/deploy-keys-v2.sh first, or CHECK_DEPS=0 to skip this check"
		exit 1
	fi
done
deploy "gno.land/r/$NS/totient/v2" "gno/r/$NS/totient/v2"
deploy "$POLL" "gno/r/$NS/totient/poll/v2"
deploy "gno.land/r/$NS/totient/guestbook/v2" "gno/r/$NS/totient/guestbook/v2"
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
echo "== Done. totient/v2, poll/v2 and guestbook/v2 are live on $CHAIN. Logins work once keys/v2's keys pass their 3-hour delay."

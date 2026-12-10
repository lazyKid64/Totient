#!/usr/bin/env bash
# Deploys the v2 key registry to onyx-1 with fresh trust settings, then has
# attesters propose Google's current signing keys, which starts their 24-hour
# public delay.
#
#   ADMIN=g1... ATTESTERS=g1aaa,g1bbb,g1ccc ATT_KEYS="attester1 attester2" \
#     ./scripts/deploy-keys-v2.sh <gnokey key that pays for the deploy>
#
# ADMIN and ATTESTERS are written into the package before it is deployed, so
# the registry starts at 2 of 3 without waiting out its 48-hour governance
# delay. ATT_KEYS names two of the attesters' gnokey keys on this machine;
# each proposes every Google key (two approvals reach the threshold). The
# exposed hackathon deployer address is refused in both roles.
#
# gnokey asks for each key's password once per transaction.
set -euo pipefail
cd "$(dirname "$0")/.."

PAYER="${1:?usage: ADMIN=... ATTESTERS=a,b,c ATT_KEYS=\"k1 k2\" $0 <payer key name>}"
: "${ADMIN:?set ADMIN to the admin address (a fresh key)}"
: "${ATTESTERS:?set ATTESTERS to 3 comma-separated attester addresses}"
: "${ATT_KEYS:?set ATT_KEYS to the gnokey names of 2 attesters on this machine}"
CHAIN="${CHAIN:-onyx-1}"
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
NS="nym-totient000"
KEYS="gno.land/r/$NS/totient/keys/v2"
EXPOSED="g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr"
ADD_FEE="${ADD_FEE:-150000ugnot}" ADD_GAS="${ADD_GAS:-100000000}"
CALL_FEE="${CALL_FEE:-50000ugnot}" CALL_GAS="${CALL_GAS:-40000000}"

IFS=',' read -r -a ATT <<<"$ATTESTERS"
[ "${#ATT[@]}" -eq 3 ] || { echo "ATTESTERS must list exactly 3 addresses"; exit 1; }
for a in "$ADMIN" "${ATT[@]}"; do
	[[ "$a" =~ ^g1[02-9ac-hj-np-z]{38}$ ]] || { echo "not a g1 address: $a"; exit 1; }
	[ "$a" != "$EXPOSED" ] || { echo "refusing the exposed deployer address $EXPOSED"; exit 1; }
done
[ "$(printf '%s\n' "${ATT[@]}" | sort -u | wc -l)" -eq 3 ] || { echo "ATTESTERS has duplicates"; exit 1; }

gk() {
	if [ -n "${GNOKEY_TEST_PASSWORD:-}" ]; then
		printf '%s\n' "$GNOKEY_TEST_PASSWORD" | gnokey "$@"
	else
		gnokey "$@"
	fi
}

# tx runs one transaction, retrying stale-sequence failures. A realm refusal
# that means "already done" (passed as $1) counts as success.
tx() {
	local done_msg="$1" out
	shift
	for attempt in 1 2 3; do
		out="$(gk "$@" 2>&1 || true)"
		if grep -q "^OK!" <<<"$out"; then
			grep -E "OK!|GAS USED|HEIGHT|TX HASH" <<<"$out"
			return 0
		fi
		if [ -n "$done_msg" ] && grep -q "$done_msg" <<<"$out"; then
			echo "   already done ($done_msg)"
			return 0
		fi
		grep -iE "error|panic|keys:" <<<"$out" | head -5 || true
		echo "   attempt $attempt failed"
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

[ "${CHECK_DEPS:-1}" = 0 ] || for dep in gno.land/p/nt/avl/v0 gno.land/p/nt/markdown/sanitize/v0 "gno.land/p/$NS/rs256"; do
	[ "$(status "$dep")" = "live" ] || { echo "dependency $dep is not live on $CHAIN"; exit 1; }
done

st="$(status "$KEYS")"
if [ "$st" = "live" ]; then
	echo "== $KEYS is already live"
else
	if [ "$st" != "inert" ]; then
		stage="$(mktemp -d)"
		src="gno/r/$NS/totient/keys/v2"
		cp "$src"/gnomod.toml "$stage"/
		for f in "$src"/*.gno; do
			case "$f" in *_test.gno | */config.gno) ;; *) cp "$f" "$stage"/ ;; esac
		done
		cat >"$stage"/config.gno <<GNO
package keys

// Trust settings written by scripts/deploy-keys-v2.sh at deploy time.
var (
	admin     address = "$ADMIN"
	attesters         = []address{
		"${ATT[0]}",
		"${ATT[1]}",
		"${ATT[2]}",
	}
	threshold = 2
)
GNO
		echo "== deploying $KEYS"
		echo "   admin $ADMIN, attesters ${ATT[*]}, threshold 2"
		tx "" maketx addpkg -pkgpath "$KEYS" -pkgdir "$stage" \
			-gas-fee "$ADD_FEE" -gas-wanted "$ADD_GAS" -max-deposit 100000000ugnot \
			-broadcast -chainid "$CHAIN" -remote "$REMOTE" ${GNOKEY_TEST_PASSWORD:+-insecure-password-stdin} "$PAYER"
	fi
	echo "== waiting for the approvals oracle to enable $KEYS (up to 10 minutes)"
	for _ in $(seq 1 60); do
		[ "$(status "$KEYS")" = "live" ] && break
		sleep 10
	done
	[ "$(status "$KEYS")" = "live" ] || { echo "   not live after 10 minutes; run this script again later"; exit 1; }
	echo "   live"
fi

key_status() {
	gnokey query vm/qeval -data "$KEYS.Status(\"$1\")" -remote "$REMOTE" 2>/dev/null | sed -n 's/^data: ("\(.*\)" string)$/\1/p'
}

echo "== reading Google's current signing keys"
GOOGLE_KEYS="$(cd tools/jwkshex && go run .)"
for who in $ATT_KEYS; do
	while read -r kid n <&3; do
		echo "== $who proposes Google key $kid"
		tx "already approved\|public delay" maketx call -pkgpath "$KEYS" -func ProposeKey -args "$kid" -args "$n" \
			-gas-fee "$CALL_FEE" -gas-wanted "$CALL_GAS" \
			-broadcast -chainid "$CHAIN" -remote "$REMOTE" ${GNOKEY_TEST_PASSWORD:+-insecure-password-stdin} "$who"
		echo "   now: $(key_status "$kid")"
	done 3<<<"$GOOGLE_KEYS"
done

echo
echo "== Done. Google's keys become usable in $KEYS 24 hours after the second approval."

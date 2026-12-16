#!/usr/bin/env bash
# Deploys ONLY Totient's production v2 stack (+ Attack Lab) to Gno.land mainnet
# (gnoland-1) without spending storage deposit on legacy v1 realms:
#
#   0. claim the nym-totient000 namespace (r/sys/namereg/v0.Register)
#   1. p/nym-totient000/rs256
#   2. p/nym-totient000/jwt
#   3. r/nym-totient000/totient/keys/v2   (via deploy-keys-v2.sh)
#   4. r/nym-totient000/totient/v2        (via deploy-v2.sh)
#   5. r/nym-totient000/totient/poll/v2
#   6. r/nym-totient000/totient/guestbook/v2
#   7. r/nym-totient000/totient/lab
#   8. r/nym-totient000/totient/account   (only with WITH_ACCOUNT=1)
#
# Usage:
#   ADMIN=g1... ATTESTERS=g1a,g1b,g1c ATT_KEYS="att1 att2" \
#     ./scripts/deploy-mainnet.sh deployer
#
# The payer must be the SAME key that deployed on testnet (the hackathon rule),
# i.e. `deployer`; it also receives the organisers' mainnet GNOT. ADMIN and
# ATTESTERS must be fresh mainnet keys (mainadmin, att1..att3), never the
# testnet ones. Defaults to CHAIN=gnoland-1 and https://rpc.gno.land:443.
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

qeval() {
	gnokey query vm/qeval -data "$1" -remote "$REMOTE" 2>/dev/null | sed -n 's/^data: //p'
}

param() {
	gnokey query "params/$1" -remote "$REMOTE" 2>/dev/null | sed -n 's/^data: //p'
}

PAYER_ADDR="$(gnokey list 2>/dev/null | sed -n "s/^[0-9]*\. $PAYER (.*addr: \(g1[0-9a-z]*\).*/\1/p" | head -1)"
[ -n "$PAYER_ADDR" ] || { echo "No gnokey key named '$PAYER' (is GNOHOME set?)"; exit 1; }
TESTNET_DEPLOYER="${TESTNET_DEPLOYER:-g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr}"
if [ "$CHAIN" = gnoland-1 ] && [ "$PAYER_ADDR" != "$TESTNET_DEPLOYER" ]; then
	echo "Refusing: the hackathon needs mainnet published by the testnet deployer ($TESTNET_DEPLOYER), not $PAYER_ADDR."
	echo "Run it with the 'deployer' key, or set TESTNET_DEPLOYER to override."
	exit 1
fi

# ---- preflight: read-only facts about the chain and the payer -------------
echo "== preflight on $CHAIN as $PAYER ($PAYER_ADDR)"
echo "   balance:                $(gnokey query "bank/balances/$PAYER_ADDR" -remote "$REMOTE" 2>/dev/null | sed -n 's/^data: //p')"
echo "   code_submission_policy: $(param vm:p:code_submission_policy)"
echo "   storage_price:          $(param vm:p:storage_price)"
echo "   restricted_denoms:      $(param bank:p:restricted_denoms)"
if [ -n "$(param vm:p:syscla_pkgpath)" ] && [ "$(qeval "gno.land/r/sys/cla.HasValidSignature(\"$PAYER_ADDR\")")" = "(false bool)" ]; then
	echo "This chain requires a signed CLA before addpkg. Read it on https://gno.land/r/sys/cla,"
	echo "sign it yourself with gnokey (r/sys/cla Sign), then re-run this script."
	exit 1
fi

# ---- step 0: own the nym-totient000 namespace -----------------------------
# Mainnet only lets an address deploy under gno.land/{p,r}/<name>/ if it holds
# <name> in r/sys/users. Names are claimed with r/sys/namereg/v0.Register,
# which must be a direct maketx call whose -send equals the current price.
if [ "$(qeval "gno.land/r/sys/names.IsAuthorizedAddressForNamespace(\"$PAYER_ADDR\", \"$NS\")")" = "(true bool)" ]; then
	echo "== $PAYER_ADDR may already deploy under $NS"
elif [ "$(qeval "gno.land/r/sys/users.IsNameTaken(\"$NS\")")" = "(true bool)" ]; then
	echo "The name $NS is registered to another address. Pick another nym-<5-13 letters><3 digits>"
	echo "name, change NS in this script and rename gno/{p,r}/$NS, then re-run."
	exit 1
else
	PRICE="${NAME_PRICE:-0}"
	echo "== registering $NS for $PAYER_ADDR (price ${PRICE}ugnot; set NAME_PRICE if governance raised it)"
	SEND=()
	[ "$PRICE" != "0" ] && SEND=(-send "${PRICE}ugnot")
	gk maketx call -pkgpath gno.land/r/sys/namereg/v0 -func Register -args "$NS" "${SEND[@]}" \
		-gas-fee 1000000ugnot -gas-wanted 60000000 -max-deposit 5000000ugnot \
		-broadcast -chainid "$CHAIN" -remote "$REMOTE" ${GNOKEY_TEST_PASSWORD:+-insecure-password-stdin} "$PAYER"
	[ "$(qeval "gno.land/r/sys/names.IsAuthorizedAddressForNamespace(\"$PAYER_ADDR\", \"$NS\")")" = "(true bool)" ] ||
		{ echo "Registered, but the chain does not yet authorize $PAYER_ADDR for $NS. Check gno.land/r/sys/users."; exit 1; }
fi

deploy_pkg "gno.land/p/$NS/rs256" "gno/p/$NS/rs256"
deploy_pkg "gno.land/p/$NS/jwt"   "gno/p/$NS/jwt"

CHAIN="$CHAIN" REMOTE="$REMOTE" ADMIN="$ADMIN" ATTESTERS="$ATTESTERS" ATT_KEYS="$ATT_KEYS" \
	./scripts/deploy-keys-v2.sh "$PAYER"

CHAIN="$CHAIN" REMOTE="$REMOTE" ./scripts/deploy-v2.sh "$PAYER"

# The Attack Lab in the repo runs against totient/v1 on onyx-1. Mainnet has
# only v2, so stage a copy that calls v2's verifier, with tokens crafted for
# gnoland-1 (tools/gen_lab.py, see scripts/mainnet/lab_attacks.gno.txt).
LAB_STAGE="$(mktemp -d)"
cp gno/r/$NS/totient/lab/gnomod.toml gno/r/$NS/totient/lab/lab.gno "$LAB_STAGE"/
cp scripts/mainnet/lab_attacks.gno.txt "$LAB_STAGE"/attacks.gno
sed -i.bak -e "s#gno.land/r/$NS/totient/v1\"#gno.land/r/$NS/totient/v2\"#g" -e 's#totient\.Verify(#totient.VerifyWithModulus(#' "$LAB_STAGE"/lab.gno
rm -f "$LAB_STAGE"/lab.gno.bak
grep -q "for $CHAIN, gno.land/r/$NS/totient/v2" "$LAB_STAGE"/attacks.gno ||
	echo "   note: the lab tokens were crafted for another chain; regenerate them with tools/gen_lab.py for $CHAIN"
deploy_pkg "gno.land/r/$NS/totient/lab" "$LAB_STAGE"
rm -rf "$LAB_STAGE"

# Totient Account (GNOT escrow, 5 GNOT per identity, 25 GNOT realm-wide) goes
# to mainnet only after its go/no-go: pass WITH_ACCOUNT=1 to include it.
if [ "${WITH_ACCOUNT:-0}" = 1 ]; then
	[ -d "gno/r/$NS/totient/account" ] || { echo "WITH_ACCOUNT=1 but gno/r/$NS/totient/account is missing (merge PR 5 first)"; exit 1; }
	deploy_pkg "gno.land/r/$NS/totient/account" "gno/r/$NS/totient/account"
	echo "   then set NEXT_PUBLIC_ACCOUNT_REALM=gno.land/r/$NS/totient/account in Vercel"
fi

echo ""
echo "Mainnet v2 + Attack Lab deployed cleanly on $CHAIN ($REMOTE)."
echo "Next:"
echo "  1. Wait 3 hours for Google keys in keys/v2 to become active."
echo "  2. Fund your gas relayer on $CHAIN and set Vercel env vars (NEXT_PUBLIC_CHAIN_ID=$CHAIN, NEXT_PUBLIC_RPC_URL=$REMOTE, NEXT_PUBLIC_GNOWEB_URL=https://gno.land)."
echo "  3. Add Mainnet deployment link and path to the top of your DoraHacks Details before deadline."

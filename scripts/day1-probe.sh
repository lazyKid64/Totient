#!/usr/bin/env bash
# Day-1 gate on onyx-1: deploy the rs256 package and the probe realm, wait for
# the approvals oracle to enable each one, then call the probe and print the
# gas each call used.
#
# Run it on your own computer, from the repo root, with your deployer key in
# gnokey (never paste the seed phrase anywhere else):
#
#   gnokey add deployer --recover      # once; uses the deployer seed phrase
#   ./scripts/day1-probe.sh deployer
#
# Requires gnokey built from gno v1.8.1-rc.1 (see docs/DEPLOY.md).
set -euo pipefail

KEY="${1:?usage: $0 <gnokey key name>}"
CHAIN="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"
NS="nym-totient000"
RS256="gno.land/p/$NS/rs256"
PROBE="gno.land/r/$NS/totient/probe"

status() {
	gnokey query vm/qpkgmeta_json -data "$1" -remote "$REMOTE" 2>/dev/null |
		sed -n 's/.*"status":"\([a-z]*\)".*/\1/p'
}

deploy() { # path dir
	local st
	st="$(status "$1")"
	if [ "$st" = "live" ]; then
		echo "== $1 is already live, skipping"
		return
	fi
	if [ "$st" != "inert" ]; then
		echo "== deploying $1"
		# Upload only the package sources. Test files (the Wycheproof vectors
		# are 277 KB) would be stored on chain and cost ~40x the gas.
		local stage
		stage="$(mktemp -d)"
		cp "$2"/gnomod.toml "$stage"/
		for f in "$2"/*.gno; do
			case "$f" in *_test.gno | *_filetest.gno) ;; *) cp "$f" "$stage"/ ;; esac
		done
		echo "   files: $(cd "$stage" && ls | tr '\n' ' ')"
		gnokey maketx addpkg -pkgpath "$1" -pkgdir "$stage" \
			-gas-fee 2000000ugnot -gas-wanted 200000000 -max-deposit 100000000ugnot \
			-broadcast -chainid "$CHAIN" -remote "$REMOTE" "$KEY"
	fi
	echo "== waiting for the approvals oracle to enable $1"
	for _ in $(seq 1 60); do
		st="$(status "$1")"
		[ "$st" = "live" ] && { echo "   live"; return; }
		sleep 10
	done
	echo "   still $st after 10 minutes; raw status:"
	gnokey query vm/qpkgmeta_json -data "$1" -remote "$REMOTE"
	exit 1
}

call() { # func
	echo "== calling $1"
	gnokey maketx call -pkgpath "$PROBE" -func "$1" \
		-gas-fee 1000000ugnot -gas-wanted 100000000 \
		-broadcast -chainid "$CHAIN" -remote "$REMOTE" "$KEY" | tee "/tmp/totient-$1.txt"
}

deploy "$RS256" gno/p/$NS/rs256
deploy "$PROBE" gno/r/$NS/totient/probe
call ProbeRS256
call ProbeTampered

echo
echo "== Day-1 result (send these lines back):"
grep -H -E "GAS USED|OK!|Data:" /tmp/totient-ProbeRS256.txt /tmp/totient-ProbeTampered.txt || true

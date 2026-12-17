#!/usr/bin/env bash
# End-to-end test of the web app and relayer against a local gnodev node.
# Needs gnodev built from the gno checkout (GNOROOT, default ~/src/gno).
# For the test only, the keys realm's delay is 0 and its admin is test1.
# E2E_VERSION=v2 runs the app against the v2 realms (default v1).
# E2E_CHAIN=gnoland-1 names the local chain like mainnet (default dev).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GNOROOT="${GNOROOT:-$HOME/src/gno}"
WORK="$(mktemp -d)"
LOGS="$WORK/logs"; mkdir -p "$LOGS"
PIDS=()
cleanup() {
	for p in "${PIDS[@]}"; do pkill -P "$p" 2>/dev/null || true; kill "$p" 2>/dev/null || true; done
	fuser -k -n tcp 3100 >/dev/null 2>&1 || true
}
trap cleanup EXIT
# Free the ports a previous run may have left behind.
for port in 3100 26657; do
	fuser -k -n tcp "$port" >/dev/null 2>&1 && sleep 1 || true
done

# Stage the packages without tests, patched for a dev chain.
E2E_VERSION="${E2E_VERSION:-v1}"
E2E_CHAIN="${E2E_CHAIN:-dev}"
PKGS="p/nym-totient000/rs256 p/nym-totient000/jwt r/nym-totient000/totient/keys r/nym-totient000/totient/v1 r/nym-totient000/totient/poll r/nym-totient000/totient/lab r/nym-totient000/totient/guestbook"
[ "$E2E_VERSION" = v2 ] && PKGS="$PKGS r/nym-totient000/totient/keys/v2 r/nym-totient000/totient/v2 r/nym-totient000/totient/poll/v2 r/nym-totient000/totient/guestbook/v2 r/nym-totient000/totient/account/v2 p/nym-totient000/github r/nym-totient000/totient/repo r/nym-totient000/totient/org"
for d in $PKGS; do
	mkdir -p "$WORK/gno/$d"
	cp "$ROOT/gno/$d/gnomod.toml" "$WORK/gno/$d/"
	for f in "$ROOT/gno/$d"/*.gno; do
		case "$f" in *_test.gno) ;; *) cp "$f" "$WORK/gno/$d/" ;; esac
	done
done
# gnodev loads examples lazily, so stage the two we import as well.
for d in p/nt/avl/v0 p/nt/ufmt/v0 p/nt/markdown/sanitize/v0; do
	mkdir -p "$WORK/gno/$d"
	find "$GNOROOT/examples/gno.land/$d" -maxdepth 1 -type f \( -name '*.gno' -o -name gnomod.toml \) ! -name '*_test.gno' -exec cp {} "$WORK/gno/$d/" \;
done
sed -i 's/g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/g' \
	"$WORK/gno/r/nym-totient000/totient/keys/keys.gno" "$WORK/gno/r/nym-totient000/totient/poll/poll.gno"
sed -i -E 's/Delay(\s+)int64 = (24|3) \* 60 \* 60/Delay\1int64 = 0/' "$WORK/gno/r/nym-totient000/totient/keys/keys.gno"
grep -q "Delay        int64 = 0" "$WORK/gno/r/nym-totient000/totient/keys/keys.gno"
if [ "$E2E_VERSION" = v2 ]; then
	K2="$WORK/gno/r/nym-totient000/totient/keys/v2"
	cat >"$K2/config.gno" <<'GNO'
package keys

var (
	admin     address = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"
	attesters         = []address{"g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"}
	threshold         = 1
)
GNO
	sed -i -E 's/Delay(\s+)int64 = (24|3) \* 60 \* 60 /Delay\1int64 = 0 /' "$K2/keys.gno"
	grep -q "Delay        int64 = 0 " "$K2/keys.gno"
	sed -i 's/g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/g' "$WORK/gno/r/nym-totient000/totient/poll/v2/poll.gno"
fi

echo "== starting gnodev"
gnodev local -chain-id "$E2E_CHAIN" -root "$GNOROOT" -no-web -no-watch -extra-root "$WORK/gno" -C "$WORK" >"$LOGS/gnodev.log" 2>&1 &
PIDS+=($!)
for _ in $(seq 1 120); do curl -sf http://127.0.0.1:26657/status >/dev/null && break; sleep 1; done
curl -sf http://127.0.0.1:26657/status >/dev/null || { tail -40 "$LOGS/gnodev.log"; exit 1; }

echo "== building and starting the web app"
cd "$ROOT/web"
export NEXT_PUBLIC_CHAIN_ID="$E2E_CHAIN" NEXT_PUBLIC_RPC_URL=http://127.0.0.1:26657 GOOGLE_JWKS_URL=http://127.0.0.1:3199/certs GITHUB_JWKS_URL=http://127.0.0.1:3199/certs
export RELAYER_MNEMONIC="source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast"
export NEXT_DIST_DIR=.next-e2e NEXT_PUBLIC_TOTIENT_VERSION="$E2E_VERSION"
# Totient Account, company votes and GitHub releases run on the v2 realms only.
if [ "$E2E_VERSION" = v2 ]; then
	export NEXT_PUBLIC_ACCOUNT_REALM=gno.land/r/nym-totient000/totient/account/v2
	export NEXT_PUBLIC_REPO_REALM=gno.land/r/nym-totient000/totient/repo NEXT_PUBLIC_ORG_REALM=gno.land/r/nym-totient000/totient/org
else
	unset NEXT_PUBLIC_ACCOUNT_REALM NEXT_PUBLIC_REPO_REALM NEXT_PUBLIC_ORG_REALM
fi
npx next build >"$LOGS/build.log" 2>&1 || { tail -30 "$LOGS/build.log"; exit 1; }
npx next start -p 3100 >"$LOGS/web.log" 2>&1 &
PIDS+=($!)
for _ in $(seq 1 60); do curl -sf http://127.0.0.1:3100/ >/dev/null && break; sleep 1; done

echo "== running e2e tests"
npx vitest run --config vitest.e2e.config.mts || { echo "--- web log"; tail -40 "$LOGS/web.log"; echo "--- gnodev log"; tail -40 "$LOGS/gnodev.log"; exit 1; }

# E2E_HOLD=<seconds> keeps the node and web app running afterwards (for screenshots).
if [ -n "${E2E_HOLD:-}" ]; then
	echo "== holding for $E2E_HOLD s at http://127.0.0.1:3100"
	sleep "$E2E_HOLD"
fi

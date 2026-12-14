#!/usr/bin/env bash
# Try the whole flow with your real Google account right now, on a local chain.
#
# It starts a local gno.land node (gnodev) with every Totient realm, registers
# Google's current keys with the 3-hour delay set to 0 (this local copy
# only), and serves the web app at http://localhost:3000. Sign in at
# http://localhost:3000/app, then vote at /poll. Press Ctrl+C to stop.
#
#   GNOROOT=/path/to/gno ./scripts/local-demo.sh
#
# Needs: gnodev and Go (from the gno checkout at GNOROOT), Node 22, and
# http://localhost:3000/app in the Google OAuth client's redirect URIs.
# onyx-1 is not touched, and no password or real key is used: transactions
# are signed with gnodev's public test1 key.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -z "${GNOROOT:-}" ]; then
	for c in "$HOME/src/gno" "$ROOT/../gno" "$ROOT/../../gno"; do
		[ -d "$c/examples/gno.land/p/nt/avl" ] && GNOROOT="$(cd "$c" && pwd)" && break
	done
fi
[ -d "${GNOROOT:-}/examples" ] || { echo "Set GNOROOT to your gno checkout (the folder with examples/)."; exit 1; }
command -v gnodev >/dev/null || { echo "gnodev not found. Build it: cd \"$GNOROOT/contribs/gnodev\" && make install"; exit 1; }

WORK="$(mktemp -d)"
PIDS=()
cleanup() {
	echo
	echo "== stopping"
	for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null || true; done
}
trap cleanup EXIT

echo "== staging the realms (local copy: 3-hour key delay set to 0, admin = test1)"
for d in p/nym-totient000/rs256 p/nym-totient000/jwt r/nym-totient000/totient/keys r/nym-totient000/totient/v1 \
	r/nym-totient000/totient/poll r/nym-totient000/totient/lab r/nym-totient000/totient/guestbook; do
	mkdir -p "$WORK/gno/$d"
	cp "$ROOT/gno/$d/gnomod.toml" "$WORK/gno/$d/"
	for f in "$ROOT/gno/$d"/*.gno; do
		case "$f" in *_test.gno) ;; *) cp "$f" "$WORK/gno/$d/" ;; esac
	done
done
for d in p/nt/avl/v0 p/nt/ufmt/v0; do
	mkdir -p "$WORK/gno/$d"
	find "$GNOROOT/examples/gno.land/$d" -maxdepth 1 -type f \( -name '*.gno' -o -name gnomod.toml \) ! -name '*_test.gno' -exec cp {} "$WORK/gno/$d/" \;
done
sed -i 's/g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/g' \
	"$WORK/gno/r/nym-totient000/totient/keys/keys.gno" "$WORK/gno/r/nym-totient000/totient/poll/poll.gno"
sed -i -E 's/Delay(\s+)int64 = (24|3) \* 60 \* 60/Delay\1int64 = 0/' "$WORK/gno/r/nym-totient000/totient/keys/keys.gno"
grep -q "Delay        int64 = 0" "$WORK/gno/r/nym-totient000/totient/keys/keys.gno"

# Empty blocks every second keep the chain clock near real time; without them
# block time lags after idle minutes and a fresh Google token looks "issued in
# the future" (rule 12).
echo "== starting the local chain (gnodev)"
gnodev local -root "$GNOROOT" -no-web -no-watch -empty-blocks -empty-blocks-interval 1 -extra-root "$WORK/gno" -C "$WORK" >"$WORK/gnodev.log" 2>&1 &
PIDS+=($!)
for _ in $(seq 1 180); do curl -sf http://127.0.0.1:26657/status >/dev/null && break; sleep 1; done
curl -sf http://127.0.0.1:26657/status >/dev/null || { tail -40 "$WORK/gnodev.log"; exit 1; }

echo "== registering Google's current keys and opening a demo poll"
(cd "$ROOT/tools/jwkshex" && go run .) | (cd "$ROOT/web" && node scripts/local-setup.mjs)

echo "== building the web app for the local chain"
cd "$ROOT/web"
[ -d node_modules ] || npm ci
export NEXT_PUBLIC_CHAIN_ID=dev NEXT_PUBLIC_RPC_URL=http://127.0.0.1:26657 NEXT_DIST_DIR=.next-local
export RELAYER_MNEMONIC="source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast"
npx next build >"$WORK/build.log" 2>&1 || { tail -30 "$WORK/build.log"; exit 1; }
npx next start -p 3000 >"$WORK/web.log" 2>&1 &
PIDS+=($!)
for _ in $(seq 1 60); do curl -sf http://127.0.0.1:3000/ >/dev/null && break; sleep 1; done

echo
echo "== Ready. Open http://localhost:3000/app and sign in with Google, then vote at /poll."
echo "   Logs: $WORK  |  Press Ctrl+C to stop."
wait

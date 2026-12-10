#!/usr/bin/env bash
# Differential fuzzing of Totient's JWT base64url and JSON parsers against Go's
# standard library. Copies the deployed .gno sources into a temporary Go
# module and runs each fuzz target for FUZZTIME (default 60s).
#
#   tools/fuzz/run.sh            # or FUZZTIME=10m tools/fuzz/run.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$ROOT/gno/p/nym-totient000/jwt"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp "$SRC/json.gno" "$WORK/json.go"
cp "$SRC/b64.gno" "$WORK/b64.go"
# The parser's error values live in jwt.gno, which also imports chain-only
# packages; copy just the error declarations.
{
	echo 'package jwt'
	echo 'import "errors"'
	echo 'var ('
	grep -E '^\s+Err[A-Za-z0-9]+\s+= errors\.New\(' "$SRC/jwt.gno"
	echo ')'
} >"$WORK/errors.go"
cp "$ROOT/tools/fuzz/fuzz_test.go.txt" "$WORK/fuzz_test.go"
if [ -d "$ROOT/tools/fuzz/testdata" ]; then cp -r "$ROOT/tools/fuzz/testdata" "$WORK/"; fi
cd "$WORK"
go mod init totientfuzz >/dev/null 2>&1
go vet ./... 
for target in FuzzDecodeSegment FuzzParseObject; do
	echo "== $target (${FUZZTIME:-60s})"
	if ! go test -run '^$' -fuzz "^$target\$" -fuzztime "${FUZZTIME:-60s}" .; then
		mkdir -p "$ROOT/tools/fuzz/testdata"
		cp -r testdata/* "$ROOT/tools/fuzz/testdata/" 2>/dev/null || true
		echo "failing input saved under tools/fuzz/testdata"
		exit 1
	fi
done
echo "== no differences found"

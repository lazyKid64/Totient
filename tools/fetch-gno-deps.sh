#!/usr/bin/env bash
# Copy the on-chain helper packages Totient imports (p/nt/avl/v0, p/nt/ufmt/v0)
# from a gno checkout into ./gnodeps so `gno test ./gno/...` works offline.
# They are byte-identical to what onyx-1 deployed at genesis (checked against
# commit e75fef82c). gnodeps/ is gitignored.
set -euo pipefail
GNO="${1:?usage: $0 <path to gno checkout at v1.8.1-rc.1>}"
cd "$(dirname "$0")/.."
rm -rf gnodeps && mkdir gnodeps
for p in avl ufmt markdown/sanitize; do
	cp -r "$GNO/examples/gno.land/p/nt/$p/v0" "gnodeps/${p##*/}"
	rm -rf "gnodeps/${p##*/}"/*_test.gno "gnodeps/${p##*/}/filetests"
done
echo "gnodeps ready"

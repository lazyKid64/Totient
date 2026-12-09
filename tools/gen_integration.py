#!/usr/bin/env python3
"""Rebuild tests/integration/day1_probe.txtar from the current package sources.

The txtar runs inside gno's own integration harness (a real in-memory node):
copy it into a gno checkout at gno.land/pkg/integration/testdata/ and run
  go test ./gno.land/pkg/integration -run TestTestdata/day1_probe -v
"""
import pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
R = ROOT / "gno"
CALL = "-gas-fee 1000000ugnot -gas-wanted 30000000 -chainid=tendermint_test test1"
ADD = "-gas-fee 2000000ugnot -gas-wanted 60000000 -max-deposit 100000000ugnot -chainid=tendermint_test test1"
out = [
    "# Totient day-1 probe: deploy rs256 and the probe realm, then call both.", "",
    "gnoland start", "",
    f"gnokey maketx addpkg -pkgdir $WORK/rs256 -pkgpath gno.land/p/nym-totient000/rs256 {ADD}", "stdout OK!", "",
    f"gnokey maketx addpkg -pkgdir $WORK/probe -pkgpath gno.land/r/nym-totient000/totient/probe {ADD}", "stdout OK!", "",
    f"gnokey maketx call -pkgpath gno.land/r/nym-totient000/totient/probe -func ProbeRS256 {CALL}",
    "stdout '\\(\"ok\" string\\)'", "stdout OK!", "",
    f"gnokey maketx call -pkgpath gno.land/r/nym-totient000/totient/probe -func ProbeTampered {CALL}",
    "stdout 'rejected: rs256: signature does not match'", "stdout OK!", "",
]
for sub, d in [("rs256", R / "p/nym-totient000/rs256"), ("probe", R / "r/nym-totient000/totient/probe")]:
    for f in sorted(d.iterdir()):
        if f.name.endswith("_test.gno"):
            continue
        out += [f"-- {sub}/{f.name} --", f.read_text().rstrip("\n")]
(ROOT / "tests/integration/day1_probe.txtar").write_text("\n".join(out) + "\n")
print("wrote tests/integration/day1_probe.txtar")

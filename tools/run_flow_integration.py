#!/usr/bin/env python3
"""End-to-end test of the whole Totient flow on a real in-memory gno.land node.

Tokens carry real timestamps, so the txtar is generated fresh on every run:
  python3 tools/run_flow_integration.py [path to gno checkout]

It deploys rs256, jwt, keys, v1 and poll, registers a test Google key, logs in
with a signed ID token, votes through the poll with the session key, and checks
that a replayed token and a second vote are refused. For the test only, the
keys realm's 3 h delay is set to 0 and the admin addresses become test1.
"""
import base64, hashlib, json, pathlib, re, struct, subprocess, sys, time
from cryptography.hazmat.primitives.asymmetric import rsa, padding, ed25519
from cryptography.hazmat.primitives import hashes, serialization

ROOT = pathlib.Path(__file__).resolve().parent.parent
GNO = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path.home() / "src/gno")
CHAIN = "tendermint_test"
DEPLOYER, TEST1 = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr", "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"
CLIENT = "1079768263101-6tbil6qsmt6rdd6ojrcof2hmqaod6k8d.apps.googleusercontent.com"
LOGIN, POLL = "gno.land/r/nym-totient000/totient/v1", "gno.land/r/nym-totient000/totient/poll"
NOW = int(time.time())
SESS_EXP = NOW + 1800

def b64(b): return base64.urlsafe_b64encode(b).rstrip(b"=").decode()
def field(b): return struct.pack(">H", len(b)) + b

rsakey = rsa.generate_private_key(public_exponent=65537, key_size=2048)
N = rsakey.public_key().public_numbers().n.to_bytes(256, "big")
sk = ed25519.Ed25519PrivateKey.from_private_bytes(hashlib.sha256(b"flow-session").digest())
pub = sk.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)

nonce = b64(hashlib.sha256(field(b"totient/v1/nonce") + field(CHAIN.encode()) + field(LOGIN.encode())
                           + field(pub) + field(struct.pack(">Q", SESS_EXP))).digest())
h = b64(json.dumps({"alg": "RS256", "kid": "k1", "typ": "JWT"}, separators=(",", ":")).encode())
p = b64(json.dumps({"iss": "https://accounts.google.com", "azp": CLIENT, "aud": CLIENT,
                    "sub": "110169484474386276334", "email": "demo@example.com", "email_verified": True,
                    "iat": NOW - 100, "exp": NOW + 3500, "nonce": nonce}, separators=(",", ":")).encode())
token = f"{h}.{p}." + b64(rsakey.sign(f"{h}.{p}".encode(), padding.PKCS1v15(), hashes.SHA256()))
ident = hashlib.sha256(field(b"totient/v1/id") + field(b"https://accounts.google.com")
                       + field(CLIENT.encode()) + field(b"110169484474386276334")).hexdigest()
vote_msg = (field(b"totient/v1/action") + field(CHAIN.encode()) + field(LOGIN.encode()) + field(POLL.encode())
            + field(b"vote:1:0") + field(struct.pack(">Q", 0)))
vote_sig = sk.sign(vote_msg).hex()
GUEST = "gno.land/r/nym-totient000/totient/guestbook"
guest_sig = sk.sign(field(b"totient/v1/action") + field(CHAIN.encode()) + field(LOGIN.encode()) + field(GUEST.encode())
                    + field(b"guestbook:hello") + field(struct.pack(">Q", 1))).hex()

ADD = "-gas-fee 2000000ugnot -gas-wanted 200000000 -max-deposit 100000000ugnot -chainid=tendermint_test test1"
CALL = "-gas-fee 1000000ugnot -gas-wanted 100000000 -chainid=tendermint_test test1"
PKGS = [("rs256", "gno.land/p/nym-totient000/rs256"), ("jwt", "gno.land/p/nym-totient000/jwt"),
        ("keys", "gno.land/r/nym-totient000/totient/keys"), ("v1", LOGIN), ("poll", POLL),
        ("lab", "gno.land/r/nym-totient000/totient/lab"), ("guestbook", GUEST)]
call = lambda pkg, fn, *args: f"gnokey maketx call -pkgpath {pkg} -func {fn} " + " ".join(f"-args {a}" for a in args) + f" {CALL}"

out = ["# Totient full flow: deploy, register key, Google login, vote, replay refused.", "",
       "loadpkg gno.land/p/nt/avl/v0", "loadpkg gno.land/p/nt/ufmt/v0", "", "gnoland start", ""]
for d, path in PKGS:
    out += [f"gnokey maketx addpkg -pkgdir $WORK/{d} -pkgpath {path} {ADD}", "stdout OK!", ""]
out += [call("gno.land/r/nym-totient000/totient/keys", "ProposeKey", "k1", N.hex()), "stdout OK!", "",
        "# Login with the Google ID token.",
        call(LOGIN, "Login", token, pub.hex(), SESS_EXP), f"stdout '{ident}'", "stdout OK!", "",
        "# The same token again is refused.",
        "! " + call(LOGIN, "Login", token, pub.hex(), SESS_EXP), "stderr 'token already used'", "",
        call(POLL, "CreatePoll", "'Best chain?'", "'Gno|Other'", 3600), "stdout OK!", "",
        "# Vote with the session key: no wallet signature from the voter.",
        call(POLL, "Vote", 1, 0, pub.hex(), 0, vote_sig), f"stdout '{ident}'", "stdout OK!", "",
        "# The same signature again is refused (sequence moved on).",
        "! " + call(POLL, "Vote", 1, 0, pub.hex(), 0, vote_sig), "stderr 'wrong sequence'", "",
        'gnokey query vm/qeval --data "gno.land/r/nym-totient000/totient/v1.SessionOf(\\"' + pub.hex() + '\\")"', f"stdout '{ident}'", "",
        "gnokey query vm/qeval --data 'gno.land/r/nym-totient000/totient/poll.Results(1)'", "stdout 'Gno'", "",
        "# Attack Lab: a signature above the modulus is refused, and recorded.",
        call("gno.land/r/nym-totient000/totient/lab", "TryAttack", 3), "stdout 'less than the modulus'", "stdout OK!", "",
        call("gno.land/r/nym-totient000/totient/lab", "TryAttack", 13), "stdout 'duplicate JSON key'", "stdout OK!", "",
        "gnokey query vm/qrender --data gno.land/r/nym-totient000/totient/poll:", "stdout '\\| Gno \\| 1 \\|'", "",
        "# The example importer realm: the same session signs the guestbook (next sequence).",
        call(GUEST, "Sign", "hello", pub.hex(), 1, guest_sig), f"stdout '{ident}'", "stdout OK!", "",
        f"gnokey query vm/qeval --data '{GUEST}.Count()'", "stdout '\\(1 int\\)'", ""]
for d, path in PKGS:
    src = ROOT / "gno" / path.removeprefix("gno.land/")
    for f in sorted(src.iterdir()):
        if f.name.endswith("_test.gno"):
            continue
        text = f.read_text()
        if d in ("keys", "poll"):
            text = text.replace(DEPLOYER, TEST1)
        if d == "keys":
            text = re.sub(r"Delay(\s+)int64 = (?:24|3) \* 60 \* 60", r"Delay\1int64 = 0", text)
        out += [f"-- {d}/{f.name} --", text.rstrip("\n")]

dest = GNO / "gno.land/pkg/integration/testdata/totient_flow.txtar"
dest.write_text("\n".join(out) + "\n")
r = subprocess.run(["go", "test", "./gno.land/pkg/integration", "-run", "TestTestdata/totient_flow$", "-v", "-count=1"],
                   cwd=GNO, capture_output=True, text=True)
log = r.stdout + r.stderr
for line in log.splitlines():
    if line.strip().startswith("data:") or line.strip().startswith("(") or re.search(r"^\s*> gnokey maketx (call|addpkg)", line) or "GAS USED" in line or "--- " in line:
        print(re.sub(r"-args \S{60,}", "-args <long>", line.strip())[:160])
if r.returncode:
    print(log[-4000:])
sys.exit(r.returncode)

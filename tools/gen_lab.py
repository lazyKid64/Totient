#!/usr/bin/env python3
"""Generate gno/r/nym-totient000/totient/lab/attacks.gno: the Attack Lab's
crafted tokens. Each attack targets one rule; the lab runs it through the
login realm's own Verify and records the chain's answer. Attack 0 is an
honest token, a control that must pass.

The lab key is not in the key registry, so these tokens can never log in.
Its private key is generated here and thrown away.

Run from the repo root: python3 tools/gen_lab.py

For the mainnet lab, which runs against totient/v2 on gnoland-1:
  LAB_CHAIN=gnoland-1 LAB_REALM=gno.land/r/nym-totient000/totient/v2 \
    LAB_OUT=scripts/mainnet/lab_attacks.gno.txt python3 tools/gen_lab.py
"""
import base64, hashlib, hmac, json, os, pathlib, struct
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives import hashes

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / os.environ.get("LAB_OUT", "gno/r/nym-totient000/totient/lab/attacks.gno")
CLIENT = "1079768263101-6tbil6qsmt6rdd6ojrcof2hmqaod6k8d.apps.googleusercontent.com"
CHAIN = os.environ.get("LAB_CHAIN", "onyx-1")
REALM = os.environ.get("LAB_REALM", "gno.land/r/nym-totient000/totient/v1")
NOW = 1_797_400_000  # the moment the attacks are evaluated at
PUB = hashlib.sha256(b"totient attack lab session").digest()
SESS_EXP = NOW + 1800

def b64(b): return base64.urlsafe_b64encode(b).rstrip(b"=").decode()
def field(b): return struct.pack(">H", len(b)) + b
def nonce(chain=CHAIN, realm=REALM, exp=SESS_EXP):
    buf = field(b"totient/v1/nonce") + field(chain.encode()) + field(realm.encode()) + field(PUB) + field(struct.pack(">Q", exp))
    return b64(hashlib.sha256(buf).digest())

# A lab key whose modulus starts 0x80-0x9f, so "signature + modulus" still
# fits in 256 bytes for the out-of-range attack.
while True:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    n = key.public_key().public_numbers().n
    if (n >> 2040) < 0xa0:
        break
d = key.private_numbers().d
other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
N = n.to_bytes(256, "big")

def claims(**over):
    c = {"iss": "https://accounts.google.com", "azp": CLIENT, "aud": CLIENT, "sub": "110169484474386276334",
         "iat": NOW - 120, "exp": NOW + 3480, "nonce": nonce()}
    for k, v in over.items():
        c[k] = v
    return c

def enc(o): return b64(json.dumps(o, separators=(",", ":")).encode())
HDR = {"alg": "RS256", "kid": "lab-1", "typ": "JWT"}

def signed(payload=None, header=None, k=key, raw_payload=None):
    si = enc(header or HDR) + "." + (raw_payload if raw_payload is not None else enc(payload or claims()))
    return si + "." + b64(k.sign(si.encode(), padding.PKCS1v15(), hashes.SHA256()))

def raw_sig(si, em):
    return pow(int.from_bytes(em, "big"), d, n)

attacks = []
def add(name, what, token, expect, sess_exp=SESS_EXP):
    attacks.append((name, what, token, expect, sess_exp))

honest = signed()
add("Honest token (control)", "A correctly signed token for this session. It must pass, or the lab proves nothing.", honest, "")

h, p, s = honest.split(".")
add("Tampered claims", "Change the account number after Google signed the token.",
    h + "." + enc(claims(sub="999999999999999999999")) + "." + s, "signature does not match")

# PKCS#1 v1.5 with the DigestInfo NULL parameter dropped: lax parsers accept it.
si = enc(HDR) + "." + enc(claims())
digest = hashlib.sha256(si.encode()).digest()
info = bytes.fromhex("302f300b0609608648016503040201") + b"\x04\x20" + digest
em = b"\x00\x01" + b"\xff" * (256 - 3 - len(info)) + b"\x00" + info
add("Loose PKCS#1 padding", "A real RSA signature over a padding variant (DigestInfo without NULL) that lax verifiers accept.",
    si + "." + b64(raw_sig(si, em).to_bytes(256, "big")), "signature does not match")

# s + n: the same value mod n, so a verifier that skips the range check accepts it.
for i in range(200):
    si = enc(HDR) + "." + enc(claims(iat=NOW - 120 - i))
    sv = int.from_bytes(key.sign(si.encode(), padding.PKCS1v15(), hashes.SHA256()), "big")
    if sv + n < 1 << 2048:
        add("Signature above the modulus", "Add the modulus to a valid signature: same value mod n, different bytes.",
            si + "." + b64((sv + n).to_bytes(256, "big")), "less than the modulus")
        break
else:
    raise SystemExit("no signature small enough; rerun")

add("Short signature", "Drop the signature's leading byte, as some encoders do.",
    h + "." + p + "." + b64(base64.urlsafe_b64decode(s + "==")[1:]), "exactly 256 bytes")
add("alg: none", "An unsigned token that claims it needs no signature.",
    enc({"alg": "none", "kid": "lab-1"}) + "." + enc(claims()) + ".", "alg must be RS256")
si = enc({"alg": "HS256", "kid": "lab-1", "typ": "JWT"}) + "." + enc(claims())
add("HS256 key confusion", "Sign with HMAC, using the public RSA key as the secret.",
    si + "." + b64(hmac.new(N, si.encode(), hashlib.sha256).digest()), "alg must be RS256")
add("Key URL injection (jku)", "Point the verifier at an attacker's key set in the header.",
    signed(header={**HDR, "jku": "https://evil.example/keys"}), "forbidden field")
add("Token for another app", "A genuine token issued to a different client ID.",
    signed(claims(aud="1234567890-evil.apps.googleusercontent.com", azp="1234567890-evil.apps.googleusercontent.com")), "audience")
add("Look-alike issuer", "An issuer that only looks like Google.",
    signed(claims(iss="https://accounts.google.com.evil.example")), "issuer is not Google")
add("Expired token", "A token whose exp has passed.",
    signed(claims(iat=NOW - 4000, exp=NOW - 400)), "token expired")
add("Replay on another chain", "A token whose nonce binds another chain ID.",
    signed(claims(nonce=nonce(chain="test5"))), "nonce")
add("Replay on another realm", "A token whose nonce binds another login realm.",
    signed(claims(nonce=nonce(realm="gno.land/r/evil/login"))), "nonce")
dup = json.dumps(claims(), separators=(",", ":"))
dup = '{"aud":"1234567890-evil.apps.googleusercontent.com",' + dup[1:]
add("Duplicate claim", "Two \"aud\" claims: parsers disagree on which one wins.",
    signed(raw_payload=b64(dup.encode())), "duplicate JSON key")
add("Unregistered signing key", "A well-formed token signed by a key that is not the registered one.",
    signed(k=other), "signature does not match")
add("Session outlives token", "Ask for a session that ends after the token expires.",
    signed(claims(exp=NOW + 1000, nonce=nonce(exp=NOW + 1700))), "outlive", sess_exp=NOW + 1700)

go = [f"// Code generated by tools/gen_lab.py for {CHAIN}, {REALM}. DO NOT EDIT.", "", "package lab", "",
      f"const labNow int64 = {NOW}", "",
      f'const labSessionPub = "{PUB.hex()}"', "",
      f'const labModulus = "{N.hex()}"', "",
      "var attacks = []attack{"]
for name, what, token, expect, sx in attacks:
    go.append(f"\t{{Name: {json.dumps(name)}, What: {json.dumps(what)}, Expect: {json.dumps(expect)}, SessionExpiry: {sx},")
    go.append(f"\t\tToken: {json.dumps(token)}}},")
go.append("}")
OUT.write_text("\n".join(go) + "\n")
print(len(attacks), "attacks")

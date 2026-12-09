#!/usr/bin/env python3
"""Generate gno/p/nym-totient000/jwt/cases_test.gno: real RS256 tokens signed
with a fresh 2048-bit key, one valid token and one crafted token per attack in
the Totient threat model. Each case names the error it must produce ("" = ok).

Run from the repo root: python3 tools/gen_jwt_tests.py
"""
import base64, hashlib, json, pathlib, struct
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives import hashes

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "gno/p/nym-totient000/jwt/cases_test.gno"

CLIENT = "1079768263101-6tbil6qsmt6rdd6ojrcof2hmqaod6k8d.apps.googleusercontent.com"
CHAIN, REALM = "onyx-1", "gno.land/r/nym-totient000/totient/v1"
NOW = 1_797_000_000
SESSION_PUB = bytes(range(32))
SESSION_EXP = NOW + 1800

def b64(b): return base64.urlsafe_b64encode(b).rstrip(b"=").decode()

def field(b): return struct.pack(">H", len(b)) + b

def nonce(chain=CHAIN, realm=REALM, pub=SESSION_PUB, exp=SESSION_EXP):
    buf = field(b"totient/v1/nonce") + field(chain.encode()) + field(realm.encode()) + field(pub) + field(struct.pack(">Q", exp))
    return b64(hashlib.sha256(buf).digest())

key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
N = key.public_key().public_numbers().n.to_bytes(256, "big")

def sign(signing_input, k=key):
    return k.sign(signing_input, padding.PKCS1v15(), hashes.SHA256())

def claims(**over):
    c = {"iss": "https://accounts.google.com", "azp": CLIENT, "aud": CLIENT, "sub": "110169484474386276334",
         "iat": NOW - 100, "exp": NOW - 100 + 3600, "nonce": nonce()}
    for k, v in over.items():
        if v is None: c.pop(k, None)
        else: c[k] = v
    return c

def tok(header=None, payload=None, raw_header=None, raw_payload=None, k=key, sig=None):
    h = raw_header if raw_header is not None else json.dumps(header or {"alg": "RS256", "kid": "k1", "typ": "JWT"}, separators=(",", ":")).encode()
    p = raw_payload if raw_payload is not None else json.dumps(payload if payload is not None else claims(), separators=(",", ":")).encode()
    si = (b64(h) + "." + b64(p)).encode()
    s = sig if sig is not None else sign(si, k)
    return si.decode() + "." + b64(s)

good = tok()
cases = [
    ("valid token", good, ""),
    ("valid, short issuer", tok(payload=claims(iss="accounts.google.com")), ""),
    ("valid, no azp", tok(payload=claims(azp=None)), ""),
    ("valid, no typ", tok(header={"alg": "RS256", "kid": "k1"}), ""),
    ("valid, escaped key name", tok(raw_payload=json.dumps(claims(), separators=(",", ":")).replace('"sub"', '"s\\u0075b"').encode()), ""),
    # rule 1
    ("two segments", good.rsplit(".", 1)[0], "ErrSegments"),
    ("four segments", good + ".x", "ErrSegments"),
    ("too long", tok(payload=claims(pad="A" * 2000)), "ErrTooLong"),
    # rule 2
    ("padding added", good.split(".")[0] + "==." + ".".join(good.split(".")[1:]), "ErrBase64"),
    ("standard alphabet", good.replace("-", "+") if "-" in good else good.replace("_", "/"), "ErrBase64"),
    ("whitespace", good[:10] + " " + good[10:], "ErrBase64"),
    # rule 3
    ("alg none", tok(header={"alg": "none", "kid": "k1"}, sig=b""), "ErrHeaderAlg"),
    ("alg HS256", tok(header={"alg": "HS256", "kid": "k1"}), "ErrHeaderAlg"),
    ("alg lowercase", tok(header={"alg": "rs256", "kid": "k1"}), "ErrHeaderAlg"),
    ("kid missing", tok(header={"alg": "RS256"}), "ErrHeaderKid"),
    ("kid number", tok(header={"alg": "RS256", "kid": 7}), "ErrHeaderKid"),
    ("typ wrong", tok(header={"alg": "RS256", "kid": "k1", "typ": "JWS"}), "ErrHeaderTyp"),
    ("jku injection", tok(header={"alg": "RS256", "kid": "k1", "jku": "https://evil.example/keys"}), "ErrHeaderField"),
    ("jwk injection", tok(header={"alg": "RS256", "kid": "k1", "jwk": {"kty": "RSA"}}), "ErrHeaderField"),
    ("x5u injection", tok(header={"alg": "RS256", "kid": "k1", "x5u": "https://evil.example"}), "ErrHeaderField"),
    ("crit header", tok(header={"alg": "RS256", "kid": "k1", "crit": ["exp"]}), "ErrHeaderField"),
    # rule 4
    ("duplicate alg", tok(raw_header=b'{"alg":"none","alg":"RS256","kid":"k1"}'), "ErrDuplicateKey"),
    ("duplicate aud", tok(raw_payload=json.dumps(claims(), separators=(",", ":"))[:-1].encode() + b',"aud":"evil"}'), "ErrDuplicateKey"),
    ("duplicate via escape", tok(raw_payload=json.dumps(claims(), separators=(",", ":"))[:-1].encode() + b',"a\\u0075d":"evil"}'), "ErrDuplicateKey"),
    ("duplicate nested", tok(payload=claims(x=None)) if False else tok(raw_payload=json.dumps(claims(), separators=(",", ":"))[:-1].encode() + b',"x":{"a":1,"a":2}}'), "ErrDuplicateKey"),
    ("trailing bytes", tok(raw_payload=json.dumps(claims(), separators=(",", ":")).encode() + b"{}"), "ErrJSON"),
    ("too deep", tok(raw_payload=json.dumps(claims(), separators=(",", ":"))[:-1].encode() + b',"x":[[[[1]]]]}'), "ErrJSONDepth"),
    ("bad utf8", tok(raw_payload=json.dumps(claims(), separators=(",", ":"))[:-1].encode() + b',"x":"\xc3\x28"}'), "ErrUTF8"),
    ("lone surrogate", tok(raw_payload=json.dumps(claims(), separators=(",", ":"))[:-1].encode() + b',"x":"\\ud800"}'), "ErrUTF8"),
    ("control char", tok(raw_payload=json.dumps(claims(), separators=(",", ":"))[:-1].encode() + b',"x":"a\x01"}'), "ErrJSON"),
    ("not an object", tok(raw_payload=b'["iss"]'), "ErrJSON"),
    ("single quotes", tok(raw_payload=b"{'iss':'x'}"), "ErrJSON"),
    ("leading zero", tok(raw_payload=json.dumps(claims(), separators=(",", ":"))[:-1].encode() + b',"x":01}'), "ErrJSON"),
    # rules 6-9 (signature)
    ("wrong key", tok(k=other), "ErrBadSignature"),
    ("payload swapped", good.split(".")[0] + "." + tok(payload=claims(sub="attacker")).split(".")[1] + "." + good.split(".")[2], "ErrBadSignature"),
    ("empty signature", good.rsplit(".", 1)[0] + ".", "ErrSignatureLength"),
    # rules 10-15 (claims)
    ("issuer evil", tok(payload=claims(iss="https://evil.example")), "ErrIssuer"),
    ("issuer http", tok(payload=claims(iss="http://accounts.google.com")), "ErrIssuer"),
    ("issuer missing", tok(payload=claims(iss=None)), "ErrIssuer"),
    ("audience other app", tok(payload=claims(aud="other.apps.googleusercontent.com")), "ErrAudience"),
    ("audience array", tok(payload=claims(aud=[CLIENT])), "ErrAudience"),
    ("azp other app", tok(payload=claims(azp="other.apps.googleusercontent.com")), "ErrAuthorizedParty"),
    ("exp as string", tok(payload=claims(exp=str(NOW + 100))), "ErrTimeClaims"),
    ("exp as float", tok(raw_payload=json.dumps(claims(), separators=(",", ":")).replace(f'"exp":{NOW + 3500}', f'"exp":{NOW + 3500}.0').encode()), "ErrTimeClaims"),
    ("expired exactly now", tok(payload=claims(iat=NOW - 3600, exp=NOW)), "ErrExpired"),
    ("issued 61s ahead", tok(payload=claims(iat=NOW + 61, exp=NOW + 61 + 3600)), "ErrIssuedInFuture"),
    ("issued 60s ahead ok", tok(payload=claims(iat=NOW + 60, exp=NOW + 60 + 3600)), ""),
    ("lifetime 3601s", tok(payload=claims(iat=NOW - 1, exp=NOW + 3600)), "ErrLifetime"),
    ("sub empty", tok(payload=claims(sub="")), "ErrSubject"),
    ("sub number", tok(payload=claims(sub=12345)), "ErrSubject"),
    ("sub 256 bytes", tok(payload=claims(sub="1" * 256)), "ErrSubject"),
    ("nonce missing", tok(payload=claims(nonce=None)), "ErrNonce"),
    ("nonce other chain", tok(payload=claims(nonce=nonce(chain="gnoland1"))), "ErrNonce"),
    ("nonce other realm", tok(payload=claims(nonce=nonce(realm="gno.land/r/evil/copy"))), "ErrNonce"),
    ("nonce other session key", tok(payload=claims(nonce=nonce(pub=bytes(32)))), "ErrNonce"),
    ("nonce other expiry", tok(payload=claims(nonce=nonce(exp=SESSION_EXP + 1))), "ErrNonce"),
]
assert len(good) < 2048
rows = "\n".join('\t{%s, %s, %s},' % (json.dumps(n), json.dumps(t), json.dumps(e)) for n, t, e in cases)
OUT.write_text(f"""// Code generated by tools/gen_jwt_tests.py. DO NOT EDIT.

package jwt

const (
	testClientID   = "{CLIENT}"
	testChainID    = "{CHAIN}"
	testRealm      = "{REALM}"
	testNow        = int64({NOW})
	testSessionExp = int64({SESSION_EXP})
	testModulus    = "{N.hex()}"
	testNonce      = "{nonce()}"
)

// tokenCases: name, token, error variable name ("" = must pass every check).
var tokenCases = []struct {{
	name, token, err string
}}{{
{rows}
}}
""")
print(len(cases), "cases; good token", len(good), "bytes")

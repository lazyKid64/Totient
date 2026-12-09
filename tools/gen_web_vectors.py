#!/usr/bin/env python3
"""Write web/src/lib/vectors.json: byte-exact vectors for the web app's
encoders. The same Python code generates the Gno test fixtures, so a web test
that matches these vectors matches the realms. Deterministic: no randomness.

Run from the repo root: python3 tools/gen_web_vectors.py
"""
import base64, hashlib, json, pathlib, struct
from cryptography.hazmat.primitives.asymmetric import ed25519
from cryptography.hazmat.primitives import serialization

ROOT = pathlib.Path(__file__).resolve().parent.parent
CLIENT = "1079768263101-6tbil6qsmt6rdd6ojrcof2hmqaod6k8d.apps.googleusercontent.com"
def b64(b): return base64.urlsafe_b64encode(b).rstrip(b"=").decode()
def field(b): return struct.pack(">H", len(b)) + b

seed = hashlib.sha256(b"totient web vectors").digest()
sk = ed25519.Ed25519PrivateKey.from_private_bytes(seed)
pub = sk.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)

nonces = []
for chain, realm, exp in [("onyx-1", "gno.land/r/nym-totient000/totient/v1", 1797001800),
                          ("dev", "gno.land/r/nym-totient000/totient/v1", 1),
                          ("onyx-1", "gno.land/r/x", 2**40 + 7)]:
    buf = field(b"totient/v1/nonce") + field(chain.encode()) + field(realm.encode()) + field(pub) + field(struct.pack(">Q", exp))
    nonces.append(dict(chain=chain, realm=realm, exp=exp, nonce=b64(hashlib.sha256(buf).digest())))

actions = []
for caller, action, seq in [("gno.land/r/nym-totient000/totient/poll", "vote:1:0", 0), ("", "hello", 7), ("gno.land/r/a", "é✓", 2**33)]:
    msg = (field(b"totient/v1/action") + field(b"onyx-1") + field(b"gno.land/r/nym-totient000/totient/v1")
           + field(caller.encode()) + field(action.encode()) + field(struct.pack(">Q", seq)))
    actions.append(dict(chain="onyx-1", login="gno.land/r/nym-totient000/totient/v1", caller=caller,
                        action=action, seq=seq, message=msg.hex(), sig=sk.sign(msg).hex()))

subs = []
for sub in ["110169484474386276334", "1"]:
    buf = field(b"totient/v1/id") + field(b"https://accounts.google.com") + field(CLIENT.encode()) + field(sub.encode())
    subs.append(dict(sub=sub, aud=CLIENT, identity=hashlib.sha256(buf).hexdigest()))

out = dict(seed=seed.hex(), pub=pub.hex(), nonces=nonces, actions=actions, identities=subs)
(ROOT / "web/src/lib/vectors.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
print("ok")

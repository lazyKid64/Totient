// Package totient (path totient/v1) is Totient's login realm. Login turns a Google ID token into a
// short session for a browser-held ed25519 key, after checking every rule of
// the Totient build spec on chain. Other realms call Authorize to learn which
// Google identity signed an action, without handling tokens themselves.
//
//	Login(token, sessionPubHex, sessionExpiry) -> identity   (rules 1-17)
//	Authorize(sessionPubHex, action, seq, sigHex) -> identity (rule 18)
package totient

import (
	"chain/runtime"
	"crypto/ed25519"
	"encoding/binary"
	"encoding/hex"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nym-totient000/jwt"
	"gno.land/r/nym-totient000/totient/keys"
)

// ClientID is Totient's Google OAuth client ID: the only accepted audience.
const ClientID = "1079768263101-6tbil6qsmt6rdd6ojrcof2hmqaod6k8d.apps.googleusercontent.com"

// MaxSession is the longest session a login can open, in seconds (rule 15).
const MaxSession int64 = 3600

// pruneBatch bounds how many expired nonces one login clears.
const pruneBatch = 8

// Session is an active login: a browser key bound to a Google identity.
type Session struct {
	Identity string // hex SHA-256 identity (rule 17)
	Expires  int64
	NextSeq  int64
	Created  int64
}

type usedNonce struct {
	nonce string
	exp   int64
}

var (
	sessions   avl.Tree // session public key (hex) -> *Session
	usedNonces avl.Tree // nonce -> token exp (rule 16)
	nonceQueue []usedNonce
	identities avl.Tree // identity -> *Profile
	logins     int
)

// Profile is the public record of an identity: never an email or name.
type Profile struct {
	FirstSeen int64
	Logins    int
	Actions   int
}

// Login checks a Google ID token and opens a session for sessionPubHex (32
// bytes, hex) until sessionExpiry (Unix seconds). It returns the identity.
// Any failed rule aborts the transaction and writes nothing.
func Login(cur realm, token, sessionPubHex string, sessionExpiry int64) string {
	pub := mustSessionKey(sessionPubHex)
	now := time.Now().Unix()
	// Rule 15 (part): the session is short and in the future.
	if sessionExpiry <= now || sessionExpiry > now+MaxSession {
		panic("totient: session expiry must be within the next hour (rule 15)")
	}
	// Rules 1-4.
	tok, err := jwt.Parse(token)
	check(err)
	// Rule 5.
	n, err := keys.Lookup(tok.KeyID)
	check(err)
	// Rules 6-9.
	check(tok.VerifySignature(n))
	// Rules 10-14: the nonce must bind this chain, this realm, this key and expiry.
	want := jwt.Nonce(runtime.ChainID(), cur.PkgPath(), pub, sessionExpiry)
	check(tok.CheckClaims(ClientID, now, want))
	// Rule 15 (rest): the session cannot outlive the token.
	if sessionExpiry > tok.Expiry() {
		panic("totient: session cannot outlive the token (rule 15)")
	}
	// Rule 16: each nonce works once.
	if usedNonces.Has(want) {
		panic("totient: token already used (rule 16)")
	}
	if sessions.Has(sessionPubHex) {
		panic("totient: session key already in use")
	}
	usedNonces.Set(want, tok.Expiry())
	nonceQueue = append(nonceQueue, usedNonce{want, tok.Expiry()})
	prune(now)

	// Rule 17.
	idb := tok.Identity()
	id := hex.EncodeToString(idb[:])
	sessions.Set(sessionPubHex, &Session{Identity: id, Expires: sessionExpiry, Created: now})
	p := profile(id, now)
	p.Logins++
	logins++
	return id
}

// Authorize is called by another realm (or a user directly) to check that
// the session key signed action with sequence number seq (rule 18). It
// returns the session's identity and advances the sequence.
//
// The signed message binds the chain, this realm, the calling realm, the
// action and the sequence, so a signature cannot be replayed elsewhere.
func Authorize(cur realm, sessionPubHex, action string, seq int64, sigHex string) string {
	pub := mustSessionKey(sessionPubHex)
	s := getSession(sessionPubHex)
	if s == nil {
		panic("totient: unknown session")
	}
	now := time.Now().Unix()
	if now >= s.Expires {
		panic("totient: session expired (rule 18)")
	}
	if seq != s.NextSeq {
		panic("totient: wrong sequence number (rule 18)")
	}
	if len(action) == 0 || len(action) > 512 {
		panic("totient: action must be 1 to 512 bytes")
	}
	sig, err := hex.DecodeString(sigHex)
	if err != nil || len(sig) != 64 {
		panic("totient: signature must be 64 bytes of hex")
	}
	msg := ActionMessage(runtime.ChainID(), cur.PkgPath(), cur.Previous().PkgPath(), action, seq)
	if !ed25519.Verify(pub, msg, sig) {
		panic("totient: bad session signature (rule 18)")
	}
	s.NextSeq++
	profile(s.Identity, now).Actions++
	return s.Identity
}

// ActionMessage is the exact byte string a session key signs for Authorize.
// Every field is length-prefixed; seq is 8 bytes big-endian.
func ActionMessage(chainID, loginRealm, callerRealm, action string, seq int64) []byte {
	var buf []byte
	buf = appendField(buf, []byte("totient/v1/action"))
	buf = appendField(buf, []byte(chainID))
	buf = appendField(buf, []byte(loginRealm))
	buf = appendField(buf, []byte(callerRealm))
	buf = appendField(buf, []byte(action))
	var b [8]byte
	binary.BigEndian.PutUint64(b[:], uint64(seq))
	return appendField(buf, b[:])
}

// SessionOf returns a session's identity, expiry and next sequence number.
func SessionOf(sessionPubHex string) (identity string, expires, nextSeq int64, ok bool) {
	s := getSession(sessionPubHex)
	if s == nil {
		return "", 0, 0, false
	}
	return s.Identity, s.Expires, s.NextSeq, true
}

func getSession(k string) *Session {
	v := sessions.Get(k)
	if v == nil {
		return nil
	}
	return v.(*Session)
}

func profile(id string, now int64) *Profile {
	if v := identities.Get(id); v != nil {
		return v.(*Profile)
	}
	p := &Profile{FirstSeen: now}
	identities.Set(id, p)
	return p
}

// prune forgets up to pruneBatch nonces whose token has expired; an expired
// token can never pass rule 12 again, so its nonce no longer needs storing.
func prune(now int64) {
	i := 0
	for i < len(nonceQueue) && i < pruneBatch && nonceQueue[i].exp <= now {
		usedNonces.Remove(nonceQueue[i].nonce)
		i++
	}
	if i > 0 {
		nonceQueue = nonceQueue[i:]
	}
}

func mustSessionKey(h string) []byte {
	b, err := hex.DecodeString(h)
	if err != nil || len(b) != 32 || len(h) != 64 || hex.EncodeToString(b) != h {
		panic("totient: session key must be 32 bytes of lowercase hex")
	}
	return b
}

func check(err error) {
	if err != nil {
		panic(err.Error())
	}
}

func appendField(buf, f []byte) []byte {
	var l [2]byte
	binary.BigEndian.PutUint16(l[:], uint16(len(f)))
	buf = append(buf, l[:]...)
	return append(buf, f...)
}

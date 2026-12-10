package totient_test

import (
	"strings"
	"testing"
	"time"

	keys "gno.land/r/nym-totient000/totient/keys/v2"
	totient "gno.land/r/nym-totient000/totient/v2"
)

const (
	attA address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5zt3w6mdyjr"
	attB address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5yt3w86z2py"
)

func setTime(unix int64) {
	ctx := testing.GetContext()
	ctx.Time = time.Unix(unix, 0)
	testing.SetContext(ctx)
}

func mustPanic(t *testing.T, want string, f func()) {
	t.Helper()
	r := revive(f)
	if r == nil {
		t.Fatalf("no abort, want %q", want)
	}
	msg := ""
	switch v := r.(type) {
	case string:
		msg = v
	case error:
		msg = v.Error()
	}
	if !strings.Contains(msg, want) {
		t.Fatalf("abort %q, want %q", msg, want)
	}
}

func TestV2(cur realm, t *testing.T) {
	// Two of the registry's three test attesters approve the test key.
	setTime(fxNow - keys.Delay - 10)
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	setTime(fxNow)

	// A v1 token (nonce bound to the v1 realm) does not open a v2 session.
	mustPanic(t, "nonce", func() { totient.Login(cross(cur), fxTokV1Realm, fxPubC, fxSessExp) })
	// nbf in the future is refused; iat that would overflow exp-iat is refused.
	mustPanic(t, "nbf", func() { totient.Login(cross(cur), fxTokNbfFuture, fxPubC, fxSessExp) })
	mustPanic(t, "iat", func() { totient.Login(cross(cur), fxTokIatOverflow, fxPubC, fxSessExp) })
	// A wallet-link token cannot be used to log in.
	mustPanic(t, "nonce", func() { totient.Login(cross(cur), fxLinkAliceX, fxPubC, fxSessExp) })

	// Identities are the same as v1's.
	if id := totient.Login(cross(cur), fxTokA, fxPubA, fxSessExp); id != fxAliceID {
		t.Fatalf("identity %s", id)
	}
	if id := totient.Login(cross(cur), fxTokNbfPast, fxPubD, fxSessExp); id != fxAliceID {
		t.Fatalf("nbf in the past: %s", id)
	}
	mustPanic(t, "already used", func() { totient.Login(cross(cur), fxTokA, fxPubA, fxSessExp) })
	totient.Login(cross(cur), fxTokBobB, fxPubB, fxSessExp)

	// Authorize binds the v2 action tag, caller realm and sequence.
	mustPanic(t, "bad session signature", func() { totient.Authorize(cross(cur), fxPubA, "hello", 0, fxSigA0OtherCaller) })
	if totient.Authorize(cross(cur), fxPubA, "hello", 0, fxSigA0) != fxAliceID {
		t.Fatal("authorize")
	}
	totient.Authorize(cross(cur), fxPubA, "hello", 1, fxSigA1)
	mustPanic(t, "reserved", func() { totient.Authorize(cross(cur), fxPubA, "totient:logout", 2, fxLogoutA2) })

	// Logout: only the session's own key, with its next sequence.
	mustPanic(t, "bad session signature", func() { totient.Logout(cross(cur), fxPubA, 2, fxLogoutByB0) })
	totient.Logout(cross(cur), fxPubA, 2, fxLogoutA2)
	if _, _, _, ok := totient.SessionOf(fxPubA); ok {
		t.Fatal("session survived logout")
	}
	mustPanic(t, "unknown session", func() { totient.Authorize(cross(cur), fxPubA, "hello", 3, fxSigA1) })

	// LinkWallet: only from the wallet named in the token's nonce.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/linker"))
	mustPanic(t, "only a wallet", func() { totient.LinkWallet(cross(cur), fxLinkAliceX, fxPubC, fxSessExp) })
	testing.SetRealm(testing.NewUserRealm(address(fxWalletY)))
	mustPanic(t, "nonce", func() { totient.LinkWallet(cross(cur), fxLinkAliceX, fxPubC, fxSessExp) })
	// A login token (no wallet in its nonce) cannot link.
	mustPanic(t, "nonce", func() { totient.LinkWallet(cross(cur), fxTokBobB, fxPubB, fxSessExp) })
	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	if id := totient.LinkWallet(cross(cur), fxLinkAliceX, fxPubC, fxSessExp); id != fxAliceID {
		t.Fatalf("link %s", id)
	}
	mustPanic(t, "already used", func() { totient.LinkWallet(cross(cur), fxLinkAliceX, fxPubC, fxSessExp) })
	if id, ok := totient.IdentityOf(address(fxWalletX)); !ok || id != fxAliceID {
		t.Fatal("IdentityOf after link")
	}
	// Alice relinks to wallet Y: her old wallet X is unlinked.
	testing.SetRealm(testing.NewUserRealm(address(fxWalletY)))
	totient.LinkWallet(cross(cur), fxLinkAliceY, fxPubE, fxSessExp)
	if _, ok := totient.IdentityOf(address(fxWalletX)); ok {
		t.Fatal("old wallet X still linked")
	}
	if a, ok := totient.AddressOf(fxAliceID); !ok || a != address(fxWalletY) {
		t.Fatal("AddressOf after relink")
	}
	// Bob links wallet Y: Alice loses her link.
	totient.LinkWallet(cross(cur), fxLinkBobY, fxPubF, fxSessExp)
	if id, _ := totient.IdentityOf(address(fxWalletY)); id != fxBobID {
		t.Fatal("wallet Y should be Bob's")
	}
	if _, ok := totient.AddressOf(fxAliceID); ok {
		t.Fatal("Alice should have no wallet")
	}
	// Bob moves to wallet X; the wallet can unlink itself.
	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	totient.LinkWallet(cross(cur), fxLinkBobX, fxPubD, fxSessExp)
	if _, ok := totient.IdentityOf(address(fxWalletY)); ok {
		t.Fatal("wallet Y still linked after Bob moved")
	}
	testing.SetRealm(testing.NewUserRealm(address(fxWalletY)))
	mustPanic(t, "not linked", func() { totient.Unlink(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	totient.Unlink(cross(cur))
	if _, ok := totient.IdentityOf(address(fxWalletX)); ok {
		t.Fatal("unlink failed")
	}
	totient.LinkWallet(cross(cur), fxLinkAliceXAgain, fxPubE, fxSessExp)

	// Links expire.
	if _, linked, expires, ok := totient.LinkOf(fxAliceID); !ok || expires != linked+totient.LinkLifetime {
		t.Fatal("LinkOf")
	}
	setTime(fxNow + totient.LinkLifetime)
	if _, ok := totient.IdentityOf(address(fxWalletX)); ok {
		t.Fatal("link outlived LinkLifetime")
	}

	// Prune: expired sessions and nonces go; the caller gets the deposit.
	mustPanic(t, "1 to 64", func() { totient.Prune(cross(cur), 0) })
	if n := totient.Prune(cross(cur), 64); n == 0 {
		t.Fatal("nothing pruned")
	}
	if _, _, _, ok := totient.SessionOf(fxPubB); ok {
		t.Fatal("expired session not pruned")
	}
	if n := totient.Prune(cross(cur), 64); n != 0 {
		t.Fatalf("second prune removed %d", n)
	}
	if !strings.Contains(totient.Render(""), "pseudonymous") {
		t.Fatal("render")
	}
}

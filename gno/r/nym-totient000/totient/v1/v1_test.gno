package totient_test

import (
	"strings"
	"testing"
	"time"

	"gno.land/r/nym-totient000/totient/keys"
	totient "gno.land/r/nym-totient000/totient/v1"
)

const deployer address = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr"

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

func TestLoginAndAuthorize(cur realm, t *testing.T) {
	// The key registry approves the test key two days before "now".
	testing.SetRealm(testing.NewUserRealm(deployer))
	setTime(fxNow - keys.Delay + 30)
	keys.ProposeKey(cross(cur), "k1", fxModulus)

	// 30 seconds before activation, login fails at the key lookup.
	setTime(fxNow)
	mustPanic(t, "delay", func() { totient.Login(cross(cur), fxTokA, fxPubA, fxSessExp) })

	setTime(fxNow + 30)

	// Session shape and lifetime (rule 15).
	mustPanic(t, "lowercase hex", func() { totient.Login(cross(cur), fxTokA, strings.ToUpper(fxPubA), fxSessExp) })
	mustPanic(t, "lowercase hex", func() { totient.Login(cross(cur), fxTokA, fxPubA[:62], fxSessExp) })
	mustPanic(t, "within the next hour", func() { totient.Login(cross(cur), fxTokA, fxPubA, fxNow+30) })
	mustPanic(t, "within the next hour", func() { totient.Login(cross(cur), fxTokA, fxPubA, fxNow+30+3601) })
	mustPanic(t, "outlive", func() { totient.Login(cross(cur), fxTokLong, fxPubC, fxSessLong) })

	// Nonce binding (rules 13-14): wrong chain, wrong realm, other session key or expiry.
	mustPanic(t, "nonce", func() { totient.Login(cross(cur), fxTokWrongChain, fxPubC, fxSessExp) })
	mustPanic(t, "nonce", func() { totient.Login(cross(cur), fxTokWrongRealm, fxPubC, fxSessExp) })
	mustPanic(t, "nonce", func() { totient.Login(cross(cur), fxTokA, fxPubB, fxSessExp) })
	mustPanic(t, "nonce", func() { totient.Login(cross(cur), fxTokA, fxPubA, fxSessExp-1) })

	// Unknown key (rule 5) and a tampered signature (rules 6-9).
	mustPanic(t, "unknown", func() { totient.Login(cross(cur), fxTokUnknownKid, fxPubC, fxSessExp) })
	i := len(fxTokA) - 20
	bad := fxTokA[:i] + flip(fxTokA[i:i+1]) + fxTokA[i+1:]
	mustPanic(t, "does not match", func() { totient.Login(cross(cur), bad, fxPubA, fxSessExp) })

	// A good login returns the expected identity.
	id := totient.Login(cross(cur), fxTokA, fxPubA, fxSessExp)
	if id != fxAliceID {
		t.Fatalf("identity %s, want %s", id, fxAliceID)
	}
	gotID, exp, seq, ok := totient.SessionOf(fxPubA)
	if !ok || gotID != fxAliceID || exp != fxSessExp || seq != 0 {
		t.Fatalf("session %v %s %d %d", ok, gotID, exp, seq)
	}

	// Replay of the same token (rule 16).
	mustPanic(t, "already used", func() { totient.Login(cross(cur), fxTokA, fxPubA, fxSessExp) })

	// A fresh token cannot take over a session key that is already open.
	mustPanic(t, "already in use", func() { totient.Login(cross(cur), fxTokBobReuseA, fxPubA, fxSessExp-1) })

	// A second account logs in on its own session.
	if id := totient.Login(cross(cur), fxTokBobB, fxPubB, fxSessExp); id != fxBobID {
		t.Fatalf("bob identity %s", id)
	}

	// Authorize (rule 18): signature, sequence, binding.
	mustPanic(t, "unknown session", func() { totient.Authorize(cross(cur), fxPubC, "hello", 0, fxSigA0) })
	mustPanic(t, "wrong sequence", func() { totient.Authorize(cross(cur), fxPubA, "hello", 1, fxSigA1) })
	mustPanic(t, "bad session signature", func() { totient.Authorize(cross(cur), fxPubA, "hellO", 0, fxSigA0) })
	mustPanic(t, "bad session signature", func() { totient.Authorize(cross(cur), fxPubA, "hello", 0, fxSigA0OtherCaller) })
	mustPanic(t, "bad session signature", func() { totient.Authorize(cross(cur), fxPubA, "hello", 0, fxSigA0OtherChain) })
	mustPanic(t, "bad session signature", func() { totient.Authorize(cross(cur), fxPubB, "hello", 0, fxSigB0ByA) })
	mustPanic(t, "64 bytes", func() { totient.Authorize(cross(cur), fxPubA, "hello", 0, fxSigA0[:126]) })
	mustPanic(t, "1 to 512", func() { totient.Authorize(cross(cur), fxPubA, "", 0, fxSigA0) })

	if got := totient.Authorize(cross(cur), fxPubA, "hello", 0, fxSigA0); got != fxAliceID {
		t.Fatalf("authorize returned %s", got)
	}
	// The same signature cannot be used twice.
	mustPanic(t, "wrong sequence", func() { totient.Authorize(cross(cur), fxPubA, "hello", 0, fxSigA0) })
	if got := totient.Authorize(cross(cur), fxPubA, "hello", 1, fxSigA1); got != fxAliceID {
		t.Fatalf("authorize seq 1 returned %s", got)
	}

	// Wallet link: the reserved prefix is refused by Authorize.
	mustPanic(t, "reserved", func() { totient.Authorize(cross(cur), fxPubA, "totient:link:"+fxWalletX, 2, fxSigLinkX2) })
	// A realm cannot link itself (only a wallet can).
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/linker"))
	mustPanic(t, "only a wallet", func() { totient.LinkAddress(cross(cur), fxPubA, 2, fxSigLinkX2) })
	// Only the wallet named in the signed action can use the signature.
	testing.SetRealm(testing.NewUserRealm(address(fxWalletY)))
	mustPanic(t, "bad session signature", func() { totient.LinkAddress(cross(cur), fxPubA, 2, fxSigLinkX2) })
	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	if id := totient.LinkAddress(cross(cur), fxPubA, 2, fxSigLinkX2); id != fxAliceID {
		t.Fatalf("link returned %s", id)
	}
	if a, ok := totient.AddressOf(fxAliceID); !ok || a != address(fxWalletX) {
		t.Fatalf("AddressOf %s %v", a, ok)
	}
	if id, ok := totient.IdentityOf(address(fxWalletX)); !ok || id != fxAliceID {
		t.Fatal("IdentityOf after link")
	}
	// Relinking Alice to wallet Y drops the link to X.
	testing.SetRealm(testing.NewUserRealm(address(fxWalletY)))
	totient.LinkAddress(cross(cur), fxPubA, 3, fxSigLinkY3)
	if _, ok := totient.IdentityOf(address(fxWalletX)); ok {
		t.Fatal("old wallet still linked")
	}
	// Bob takes wallet Y: Alice loses her link.
	totient.LinkAddress(cross(cur), fxPubB, 0, fxSigLinkYByBob0)
	if id, _ := totient.IdentityOf(address(fxWalletY)); id != fxBobID {
		t.Fatal("wallet Y should now be Bob's")
	}
	if _, ok := totient.AddressOf(fxAliceID); ok {
		t.Fatal("Alice should have no wallet now")
	}
	testing.SetRealm(testing.NewUserRealm(deployer))

	// Sessions end at their expiry.
	setTime(fxSessExp)
	mustPanic(t, "session expired", func() { totient.Authorize(cross(cur), fxPubB, "hello", 1, fxSigB0ByA) })

	out := totient.Render("")
	if !strings.Contains(out, "2") {
		t.Fatalf("render: %s", out)
	}
}

// flip replaces each base64url character with a different one.
func flip(s string) string {
	b := []byte(s)
	for i := range b {
		if b[i] == 'A' {
			b[i] = 'B'
		} else {
			b[i] = 'A'
		}
	}
	return string(b)
}

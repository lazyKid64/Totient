package guestbook_test

import (
	"strings"
	"testing"
	"time"

	guestbook "gno.land/r/nym-totient000/totient/guestbook/v2"
	keys "gno.land/r/nym-totient000/totient/keys/v2"
	totient "gno.land/r/nym-totient000/totient/v2"
)

const (
	attA     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5zt3w6mdyjr"
	attB     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5yt3w86z2py"
	deployer address = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr"
	unlinked address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5xt3wvz8hh7"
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

func TestGuestbook(cur realm, t *testing.T) {
	setTime(fxNow - 2*keys.Delay)
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	setTime(fxNow)
	testing.SetRealm(testing.NewUserRealm(deployer))

	totient.Login(cross(cur), fxTokAliceA, fxPubA, fxSessExp)
	totient.Login(cross(cur), fxTokBobB, fxPubB, fxSessExp)

	// Input is validated before any signature work.
	mustPanic(t, "1 to 140", func() { guestbook.Sign(cross(cur), "  ", fxPubA, 0, fxSignA0) })
	mustPanic(t, "control characters", func() { guestbook.Sign(cross(cur), "a\nb", fxPubA, 0, fxSignA0) })
	mustPanic(t, "control characters", func() { guestbook.Sign(cross(cur), "a\u0085b", fxPubA, 0, fxSignA0) })
	mustPanic(t, "invisible", func() { guestbook.Sign(cross(cur), "a\u202eb", fxPubA, 0, fxSignA0) })
	// The signature covers the message: a different one fails.
	mustPanic(t, "bad session signature", func() { guestbook.Sign(cross(cur), "hello gnome", fxPubA, 0, fxSignA0) })
	// A signature meant for a direct Authorize call cannot be spent here.
	mustPanic(t, "bad session signature", func() { guestbook.Sign(cross(cur), "hello [gno](https://evil.example)", fxPubA, 0, fxSignA0Direct) })

	// Wallet-free path. Surrounding spaces are trimmed before checking.
	if id := guestbook.Sign(cross(cur), " hello [gno](https://evil.example) ", fxPubA, 0, fxSignA0); id != fxAliceID {
		t.Fatalf("alice id %s", id)
	}
	// The same signature cannot be replayed: the sequence number is spent.
	mustPanic(t, "sequence", func() { guestbook.Sign(cross(cur), "hello [gno](https://evil.example)", fxPubA, 0, fxSignA0) })
	guestbook.Sign(cross(cur), "hi from bob", fxPubB, 0, fxSignB0)
	if guestbook.Count() != 2 {
		t.Fatalf("count %d", guestbook.Count())
	}

	// Wallet path: an unlinked wallet is refused.
	testing.SetRealm(testing.NewUserRealm(unlinked))
	mustPanic(t, "not linked", func() { guestbook.SignWithWallet(cross(cur), "from a wallet") })

	// Alice links wallet X, then signs from it; her entry is replaced, not duplicated.
	// The page shows the link as text, not as a link.
	if out := guestbook.Render(""); strings.Contains(out, "](https://evil") {
		t.Fatalf("render not sanitized:\n%s", out)
	}
	testing.SetRealm(testing.NewUserRealm(fxWalletX))
	totient.LinkWallet(cross(cur), fxLinkAliceX, fxPubC, fxSessExp)
	if id := guestbook.SignWithWallet(cross(cur), "now from my wallet"); id != fxAliceID {
		t.Fatalf("wallet id %s", id)
	}
	if guestbook.Count() != 2 {
		t.Fatalf("count after wallet sign %d", guestbook.Count())
	}
	if msg, ok := guestbook.Entry(fxAliceID); !ok || msg != "now from my wallet" {
		t.Fatalf("alice entry %q %v", msg, ok)
	}
	if msg, _ := guestbook.Entry(fxBobID); msg != "hi from bob" {
		t.Fatalf("bob entry %q", msg)
	}
	if j := guestbook.JSON(0, 10); !strings.Contains(j, `"message":"now from my wallet"`) || !strings.HasPrefix(j, `[{"identity":"`+fxBobID) {
		t.Fatalf("JSON newest first: %s", j)
	}
	if !strings.Contains(guestbook.Render("9"), "") || guestbook.Render("x") != "# Guestbook\n\nNo such page.\n" {
		t.Fatal("paging")
	}
	out := guestbook.Render("")
	if !strings.Contains(out, fxAliceID[:12]) || !strings.Contains(out, "hi from bob") {
		t.Fatalf("render:\n%s", out)
	}
}

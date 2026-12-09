package guestbook_test

import (
	"strings"
	"testing"
	"time"

	"gno.land/r/nym-totient000/totient/guestbook"
	"gno.land/r/nym-totient000/totient/keys"
	totient "gno.land/r/nym-totient000/totient/v1"
)

const (
	deployer address = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr"
	unlinked address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5yt3w86z2py"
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
	testing.SetRealm(testing.NewUserRealm(deployer))
	setTime(fxNow - 2*keys.Delay)
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	setTime(fxNow)

	totient.Login(cross(cur), fxTokAliceA, fxPubA, fxSessExp)
	totient.Login(cross(cur), fxTokBobB, fxPubB, fxSessExp)

	// Input is validated before any signature work.
	mustPanic(t, "1 to 140", func() { guestbook.Sign(cross(cur), "  ", fxPubA, 0, fxSignA0) })
	mustPanic(t, "control characters", func() { guestbook.Sign(cross(cur), "a\nb", fxPubA, 0, fxSignA0) })
	// The signature covers the message: a different one fails.
	mustPanic(t, "bad session signature", func() { guestbook.Sign(cross(cur), "hello gnome", fxPubA, 0, fxSignA0) })
	// A signature meant for a direct Authorize call cannot be spent here.
	mustPanic(t, "bad session signature", func() { guestbook.Sign(cross(cur), "hello gno", fxPubA, 0, fxSignA0Direct) })

	// Wallet-free path. Surrounding spaces are trimmed before checking.
	if id := guestbook.Sign(cross(cur), " hello gno ", fxPubA, 0, fxSignA0); id != fxAliceID {
		t.Fatalf("alice id %s", id)
	}
	// The same signature cannot be replayed: the sequence number is spent.
	mustPanic(t, "sequence", func() { guestbook.Sign(cross(cur), "hello gno", fxPubA, 0, fxSignA0) })
	guestbook.Sign(cross(cur), "hi from bob", fxPubB, 0, fxSignB0)
	if guestbook.Count() != 2 {
		t.Fatalf("count %d", guestbook.Count())
	}

	// Wallet path: an unlinked wallet is refused.
	testing.SetRealm(testing.NewUserRealm(unlinked))
	mustPanic(t, "not linked", func() { guestbook.SignWithWallet(cross(cur), "from a wallet") })

	// Alice links wallet X, then signs from it; her entry is replaced, not duplicated.
	testing.SetRealm(testing.NewUserRealm(fxWalletX))
	totient.LinkAddress(cross(cur), fxPubA, 1, fxLinkX1)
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
	out := guestbook.Render("")
	if !strings.Contains(out, fxAliceID[:12]) || !strings.Contains(out, "hi from bob") {
		t.Fatalf("render:\n%s", out)
	}
}

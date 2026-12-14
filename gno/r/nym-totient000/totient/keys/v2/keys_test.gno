package keys_test

import (
	"encoding/hex"
	"strings"
	"testing"
	"time"

	keys "gno.land/r/nym-totient000/totient/keys/v2"
)

const (
	admin    address = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr"
	attA     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5zt3w6mdyjr"
	attB     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5yt3w86z2py"
	attC     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5xt3wvz8hh7"
	stranger address = "g1w3hhg6t9de6z6um5wfskuem9wghzut3w8yluyd"
)

func modulus(fill byte) string {
	b := make([]byte, 256)
	for i := range b {
		b[i] = fill
	}
	b[0] |= 0x80
	b[255] |= 1
	return hex.EncodeToString(b)
}

func advance(d int64) {
	ctx := testing.GetContext()
	ctx.Time = ctx.Time.Add(time.Duration(d) * time.Second)
	ctx.Height += d / 5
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
		t.Fatalf("abort %v, want %q", r, want)
	}
}

func wantErr(t *testing.T, kid string, want error) {
	t.Helper()
	if _, err := keys.Lookup(kid); err != want {
		t.Fatalf("Lookup(%s) = %v, want %v", kid, err, want)
	}
}

// activate takes kid with fill through threshold and its delay.
func activate(cur realm, t *testing.T, kid string, fill byte) {
	t.Helper()
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), kid, modulus(fill))
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), kid, modulus(fill))
	advance(keys.Delay)
	wantErr(t, kid, nil)
}

func TestStartsAtTwoOfThree(t *testing.T) {
	if keys.Threshold() != 2 || len(keys.Attesters()) != 3 || keys.Admin() != admin || keys.Paused() {
		t.Fatal("unexpected initial trust settings")
	}
}

func TestLifecycle(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "not an attester", func() { keys.ProposeKey(cross(cur), "k1", modulus(0x11)) })
	testing.SetRealm(testing.NewUserRealm(attA))
	mustPanic(t, "not hex", func() { keys.ProposeKey(cross(cur), "k1", "zz") })
	mustPanic(t, "256 bytes", func() { keys.ProposeKey(cross(cur), "k1", "abcd") })
	mustPanic(t, "only letters", func() { keys.ProposeKey(cross(cur), "k`1", modulus(0x11)) })
	mustPanic(t, "only letters", func() { keys.ProposeKey(cross(cur), "k/1", modulus(0x11)) })

	// A wrong modulus posted first does not block the right one.
	keys.ProposeKey(cross(cur), "k1", modulus(0x99))
	wantErr(t, "k1", keys.ErrNotApproved)
	keys.ProposeKey(cross(cur), "k1", modulus(0x11))
	mustPanic(t, "already approved", func() { keys.ProposeKey(cross(cur), "k1", modulus(0x11)) })
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "k1", modulus(0x11))
	wantErr(t, "k1", keys.ErrInDelay)
	testing.SetRealm(testing.NewUserRealm(attC))
	mustPanic(t, "public delay", func() { keys.ProposeKey(cross(cur), "k1", modulus(0x11)) })
	advance(keys.Delay - 1)
	wantErr(t, "k1", keys.ErrInDelay)
	advance(1)
	n, err := keys.Lookup("k1")
	if err != nil || hex.EncodeToString(n) != modulus(0x11) {
		t.Fatalf("active: %v", err)
	}
	n[3] ^= 0xff
	if m, _ := keys.Lookup("k1"); hex.EncodeToString(m) != modulus(0x11) {
		t.Fatal("Lookup leaked the stored modulus")
	}
	// The stale wrong proposal still needs threshold, and the active kid
	// refuses a different modulus.
	testing.SetRealm(testing.NewUserRealm(attC))
	mustPanic(t, "different modulus", func() { keys.ProposeKey(cross(cur), "k1", modulus(0x99)) })

	// Renewal: threshold attesters re-approve the same pair, no new delay.
	advance(keys.Lifetime - 10)
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "k1", modulus(0x11))
	testing.SetRealm(testing.NewUserRealm(attC))
	keys.ProposeKey(cross(cur), "k1", modulus(0x11))
	advance(20)
	wantErr(t, "k1", nil)
	advance(keys.Lifetime)
	wantErr(t, "k1", keys.ErrExpiredKey)
	j := keys.JSON()
	for _, w := range []string{`"threshold":2`, `"delay":10800`, `"govDelay":172800`, `"renewals":1`, `"paused":false`} {
		if !strings.Contains(j, w) {
			t.Fatalf("JSON lacks %s:\n%s", w, j)
		}
	}
}

func TestVetoOncePerAttester(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "v1", modulus(0x21))
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "v1", modulus(0x21))
	testing.SetRealm(testing.NewUserRealm(attC))
	keys.Veto(cross(cur), "v1", "[click](https://evil.example) ![x](y)\n# heading")
	wantErr(t, "v1", keys.ErrVetoed)
	advance(keys.Delay)
	wantErr(t, "v1", keys.ErrVetoed)
	// Threshold overrides: a fresh delay that attC cannot veto again.
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "v1", modulus(0x21))
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "v1", modulus(0x21))
	wantErr(t, "v1", keys.ErrInDelay)
	testing.SetRealm(testing.NewUserRealm(attC))
	mustPanic(t, "already vetoed", func() { keys.Veto(cross(cur), "v1", "again") })
	advance(keys.Delay)
	wantErr(t, "v1", nil)
	mustPanic(t, "already active", func() { keys.Veto(cross(cur), "v1", "late") })

	page := keys.Render("")
	if strings.Contains(page, "](https://evil") || strings.Contains(page, "\n# heading") {
		t.Fatalf("veto reason not sanitized:\n%s", page)
	}
}

func TestRevokeIsPermanent(cur realm, t *testing.T) {
	activate(cur, t, "r1", 0x31)
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.Revoke(cross(cur), "r1")
	wantErr(t, "r1", nil)
	mustPanic(t, "already voted", func() { keys.Revoke(cross(cur), "r1") })
	testing.SetRealm(testing.NewUserRealm(attC))
	keys.Revoke(cross(cur), "r1")
	wantErr(t, "r1", keys.ErrRevoked)
	testing.SetRealm(testing.NewUserRealm(attA))
	mustPanic(t, "revoked for good", func() { keys.ProposeKey(cross(cur), "r1", modulus(0x31)) })
	// A new modulus under the same kid can still be approved.
	keys.ProposeKey(cross(cur), "r1", modulus(0x32))
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "r1", modulus(0x32))
	advance(keys.Delay)
	wantErr(t, "r1", nil)
}

func TestPause(cur realm, t *testing.T) {
	activate(cur, t, "p1", 0x41)
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "only an attester or the admin", func() { keys.Pause(cross(cur), "x") })
	testing.SetRealm(testing.NewUserRealm(attC))
	keys.Pause(cross(cur), "Google key compromise")
	wantErr(t, "p1", keys.ErrPaused)
	if keys.Status("p1") != keys.ErrPaused.Error() {
		t.Fatal("Status ignores pause")
	}
	mustPanic(t, "already paused", func() { keys.Pause(cross(cur), "x") })
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.Unpause(cross(cur))
	wantErr(t, "p1", keys.ErrPaused)
	mustPanic(t, "already voted", func() { keys.Unpause(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.Unpause(cross(cur))
	wantErr(t, "p1", nil)
	mustPanic(t, "not paused", func() { keys.Unpause(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(admin))
	keys.Pause(cross(cur), "admin brake")
	if !keys.Paused() {
		t.Fatal("admin cannot pause")
	}
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.Unpause(cross(cur))
	testing.SetRealm(testing.NewUserRealm(attC))
	keys.Unpause(cross(cur))
}

func TestGovernanceTimelock(cur realm, t *testing.T) {
	// attA approves a key, then is removed: its approval stops counting.
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "g1", modulus(0x51))

	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "not the admin", func() { keys.ProposeAttesters(cross(cur), stranger.String(), 1) })
	testing.SetRealm(testing.NewUserRealm(admin))
	mustPanic(t, "threshold", func() { keys.ProposeAttesters(cross(cur), attB.String(), 2) })
	mustPanic(t, "duplicate", func() { keys.ProposeAttesters(cross(cur), attB.String()+","+attB.String(), 1) })
	keys.ProposeAttesters(cross(cur), attB.String()+","+attC.String()+","+stranger.String(), 2)
	mustPanic(t, "public delay", func() { keys.ApplyAttesters(cross(cur)) })
	advance(keys.GovDelay)
	testing.SetRealm(testing.NewUserRealm(stranger))
	keys.ApplyAttesters(cross(cur))
	if keys.Threshold() != 2 || keys.Attesters()[2] != stranger {
		t.Fatal("attester set not applied")
	}
	mustPanic(t, "no attester change", func() { keys.ApplyAttesters(cross(cur)) })

	// attB alone is 1 current approval: attA's no longer counts.
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "g1", modulus(0x51))
	wantErr(t, "g1", keys.ErrNotApproved)
	testing.SetRealm(testing.NewUserRealm(stranger))
	keys.ProposeKey(cross(cur), "g1", modulus(0x51))
	wantErr(t, "g1", keys.ErrInDelay)
	testing.SetRealm(testing.NewUserRealm(attA))
	mustPanic(t, "not an attester", func() { keys.Revoke(cross(cur), "g1") })

	// Cancel: one attester is not enough, threshold is.
	testing.SetRealm(testing.NewUserRealm(admin))
	keys.ProposeAttesters(cross(cur), attB.String(), 1)
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.CancelGovernance(cross(cur))
	mustPanic(t, "already voted", func() { keys.CancelGovernance(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(attC))
	keys.CancelGovernance(cross(cur))
	advance(keys.GovDelay)
	mustPanic(t, "no attester change", func() { keys.ApplyAttesters(cross(cur)) })
	mustPanic(t, "nothing scheduled", func() { keys.CancelGovernance(cross(cur)) })

	// Two-step admin hand-over with a public delay.
	testing.SetRealm(testing.NewUserRealm(admin))
	keys.TransferAdmin(cross(cur), attC)
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "no admin hand-over", func() { keys.AcceptAdmin(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(attC))
	mustPanic(t, "public delay", func() { keys.AcceptAdmin(cross(cur)) })
	advance(keys.GovDelay)
	keys.AcceptAdmin(cross(cur))
	if keys.Admin() != attC {
		t.Fatal("admin not handed over")
	}
	testing.SetRealm(testing.NewUserRealm(admin))
	mustPanic(t, "not the admin", func() { keys.TransferAdmin(cross(cur), admin) })

	page := keys.Render("")
	for _, w := range []string{"AdminChanged", "AttestersChanged", "GovernanceCancelled", "active"} {
		if !strings.Contains(page, w) {
			t.Errorf("Render lacks %q", w)
		}
	}
}

package keys_test

import (
	"encoding/hex"
	"strings"
	"testing"
	"time"

	"gno.land/r/nym-totient000/totient/keys"
)

const (
	deployer address = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr"
	attA     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5zt3w6mdyjr"
	attB     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5yt3w86z2py"
	attC     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5xt3wvz8hh7"
	stranger address = "g1w3hhg6t9de6z6um5wfskuem9wghzut3w8yluyd"
)

// A syntactically valid 2048-bit modulus: top bit set, odd.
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

// mustPanic asserts that f aborts with a message containing want. revive
// catches aborts that cross the realm boundary, which recover cannot.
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

func TestRegistryLifecycle(cur realm, t *testing.T) {
	for _, a := range []address{attA, attB, attC, stranger} {
		if !a.IsValid() {
			t.Fatalf("invalid test address %s", a)
		}
	}
	// Only the admin can set the attester set.
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "not the admin", func() { keys.SetAttesters(cross(cur), attA.String()+","+attB.String(), 1) })
	testing.SetRealm(testing.NewUserRealm(deployer))
	mustPanic(t, "threshold", func() { keys.SetAttesters(cross(cur), attA.String(), 2) })
	mustPanic(t, "duplicate", func() { keys.SetAttesters(cross(cur), attA.String()+","+attA.String(), 1) })
	keys.SetAttesters(cross(cur), attA.String()+","+attB.String()+","+attC.String(), 2)
	if keys.Threshold() != 2 || len(keys.Attesters()) != 3 {
		t.Fatal("attester set not applied")
	}

	// Non-attesters cannot propose; bad moduli are refused.
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "not an attester", func() { keys.ProposeKey(cross(cur), "k1", modulus(0x11)) })
	testing.SetRealm(testing.NewUserRealm(attA))
	mustPanic(t, "not hex", func() { keys.ProposeKey(cross(cur), "k1", "zz") })
	mustPanic(t, "256 bytes", func() { keys.ProposeKey(cross(cur), "k1", "abcd") })

	// 1 of 2 approvals: not usable.
	keys.ProposeKey(cross(cur), "k1", modulus(0x11))
	if _, err := keys.Lookup("k1"); err != keys.ErrNotApproved {
		t.Fatalf("after 1 approval: %v", err)
	}
	mustPanic(t, "already approved", func() { keys.ProposeKey(cross(cur), "k1", modulus(0x11)) })

	// A different modulus for the same kid is refused.
	testing.SetRealm(testing.NewUserRealm(attB))
	mustPanic(t, "different modulus", func() { keys.ProposeKey(cross(cur), "k1", modulus(0x22)) })

	// 2 of 2: in delay until 24 hours pass.
	keys.ProposeKey(cross(cur), "k1", modulus(0x11))
	if _, err := keys.Lookup("k1"); err != keys.ErrInDelay {
		t.Fatalf("in delay: %v", err)
	}
	advance(keys.Delay - 10)
	if _, err := keys.Lookup("k1"); err != keys.ErrInDelay {
		t.Fatalf("10 s before activation: %v", err)
	}
	advance(10)
	n, err := keys.Lookup("k1")
	if keys.Status("k1") != "active" || keys.Status("nope") != keys.ErrUnknownKey.Error() {
		t.Fatalf("Status: %q %q", keys.Status("k1"), keys.Status("nope"))
	}
	if err != nil || hex.EncodeToString(n) != modulus(0x11) {
		t.Fatalf("active: %v", err)
	}
	j := keys.JSON()
	for _, want := range []string{`"threshold":2`, `"kid":"k1","status":"active","approvals":2`, `"delay":86400`} {
		if !strings.Contains(j, want) {
			t.Fatalf("JSON lacks %s:\n%s", want, j)
		}
	}
	// The returned modulus is a copy.
	n[5] ^= 0xff
	if m, _ := keys.Lookup("k1"); hex.EncodeToString(m) != modulus(0x11) {
		t.Fatal("Lookup leaked the stored modulus")
	}

	// Veto is only for keys not yet active.
	testing.SetRealm(testing.NewUserRealm(attC))
	mustPanic(t, "already active", func() { keys.Veto(cross(cur), "k1", "late") })

	// Revoke needs 2 votes.
	keys.Revoke(cross(cur), "k1")
	if _, err := keys.Lookup("k1"); err != nil {
		t.Fatalf("after 1 revoke vote: %v", err)
	}
	mustPanic(t, "already voted", func() { keys.Revoke(cross(cur), "k1") })
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.Revoke(cross(cur), "k1")
	if _, err := keys.Lookup("k1"); err != keys.ErrRevoked {
		t.Fatalf("revoked: %v", err)
	}

	// A veto during the delay blocks a key; it can then be proposed afresh.
	keys.ProposeKey(cross(cur), "k2", modulus(0x33))
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "k2", modulus(0x33))
	testing.SetRealm(testing.NewUserRealm(attC))
	keys.Veto(cross(cur), "k2", "modulus does not match Google's \"published\" key\n")
	if j := keys.JSON(); !strings.Contains(j, `Google's \"published\" key\u000a"`) || !strings.Contains(j, `"kid":"k2","status":"keys: key was vetoed (rule 19)"`) {
		t.Fatalf("veto in JSON:\n%s", j)
	}
	advance(keys.Delay)
	if _, err := keys.Lookup("k2"); err != keys.ErrVetoed {
		t.Fatalf("vetoed: %v", err)
	}
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "k2", modulus(0x44))
	if _, err := keys.Lookup("k2"); err != keys.ErrNotApproved {
		t.Fatalf("re-proposed: %v", err)
	}

	// Keys expire 30 days after activation.
	keys.ProposeKey(cross(cur), "k3", modulus(0x55))
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "k3", modulus(0x55))
	advance(keys.Delay + keys.Lifetime - 1)
	if _, err := keys.Lookup("k3"); err != nil {
		t.Fatalf("1 s before expiry: %v", err)
	}
	advance(1)
	if _, err := keys.Lookup("k3"); err != keys.ErrExpiredKey {
		t.Fatalf("expired: %v", err)
	}
	if _, err := keys.Lookup("nope"); err != keys.ErrUnknownKey {
		t.Fatalf("unknown: %v", err)
	}

	page := keys.Render("")
	for _, want := range []string{"revoked", "vetoed", "expired", "awaiting approvals", "Recent events"} {
		if !strings.Contains(page, want) {
			t.Errorf("Render missing %q", want)
		}
	}

	// Admin hand-over.
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "not the admin", func() { keys.TransferAdmin(cross(cur), stranger) })
	testing.SetRealm(testing.NewUserRealm(deployer))
	keys.TransferAdmin(cross(cur), attA)
	mustPanic(t, "not the admin", func() { keys.SetAttesters(cross(cur), attA.String(), 1) })
}

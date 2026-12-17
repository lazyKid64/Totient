package org_test

import (
	"encoding/hex"
	"strings"
	"testing"
	"time"

	keys "gno.land/r/nym-totient000/totient/keys/v2"
	"gno.land/r/nym-totient000/totient/org"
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
	msg, _ := r.(string)
	if !strings.Contains(msg, want) {
		t.Fatalf("abort %q, want %q", msg, want)
	}
}

func TestOrg(cur realm, t *testing.T) {
	setTime(fxNow - 2*keys.Delay)
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	setTime(fxNow)
	totient.Login(cross(cur), fxTokAliceA, fxPubA, fxSessExp)
	totient.Login(cross(cur), fxTokBobC, fxPubC, fxSessExp)
	totient.Login(cross(cur), fxTokCarolD, fxPubD, fxSessExp)

	create := func(name, q, opts, root string, n int, dur, seq int64, sig string) int {
		return org.Create(cross(cur), name, q, opts, root, n, dur, fxPubA, seq, sig)
	}
	q := "Move the office?"
	mustPanic(t, "2 to 8 options", func() { create("Acme Ltd", q, "Yes", fxRoot, 5, 3600, 0, fxCreate0) })
	mustPanic(t, "organiser must be", func() { create(" ", q, "Yes|No", fxRoot, 5, 3600, 0, fxCreate0) })
	mustPanic(t, "does not print", func() { create("Acme\u202e", q, "Yes|No", fxRoot, 5, 3600, 0, fxCreate0) })
	mustPanic(t, "root must be", func() { create("Acme Ltd", q, "Yes|No", "ab", 5, 3600, 0, fxCreate0) })
	mustPanic(t, "2 to 1024", func() { create("Acme Ltd", q, "Yes|No", fxRoot, 1025, 3600, 0, fxCreate0) })
	mustPanic(t, "duration", func() { create("Acme Ltd", q, "Yes|No", fxRoot, 5, 1, 0, fxCreate0) })
	// The signature covers every argument: a relayer cannot change one.
	mustPanic(t, "bad session signature", func() { create("Evil Ltd", q, "Yes|No", fxRoot, 5, 3600, 0, fxCreate0) })
	mustPanic(t, "bad session signature", func() { create("Acme Ltd", q, "Yes|No", fxRoot, 6, 3600, 0, fxCreate0) })
	if id := create("Acme Ltd", q, "Yes|No", fxRoot, 5, 3600, 0, fxCreate0); id != 1 {
		t.Fatal(id)
	}

	vote := func(opt, i int, pub, proof, isig, sess string, seq int64, sig string) string {
		return org.Vote(cross(cur), 1, opt, i, pub, proof, isig, sess, seq, sig)
	}
	// No invite, somebody else's invite, or a wrong place in the tree.
	mustPanic(t, "not for this vote", func() { vote(0, 1, fxPubC, fxProof1, fxBobInvite, fxPubC, 0, fxBobVote) })
	mustPanic(t, "not for this vote", func() { vote(0, 2, fxInv1, fxProof1, fxBobInvite, fxPubC, 0, fxBobVote) })
	mustPanic(t, "not for this vote", func() { vote(0, 1, fxInv1, fxProof2, fxBobInvite, fxPubC, 0, fxBobVote) })
	mustPanic(t, "not for this vote", func() { vote(0, 1, fxInv1, "", fxBobInvite, fxPubC, 0, fxBobVote) })
	mustPanic(t, "not for this vote", func() { vote(0, 1, fxInv1, fxProof1+fxProof1, fxBobInvite, fxPubC, 0, fxBobVote) })
	mustPanic(t, "no such option", func() { vote(2, 1, fxInv1, fxProof1, fxBobInvite, fxPubC, 0, fxBobVote) })
	mustPanic(t, "bad session signature", func() { vote(1, 1, fxInv1, fxProof1, fxBobInvite, fxPubC, 0, fxBobVote) })
	if id := vote(0, 1, fxInv1, fxProof1, fxBobInvite, fxPubC, 0, fxBobVote); id != fxBobID {
		t.Fatal(id)
	}
	// gno test keeps the sequence number after an abort (a chain rolls it
	// back), so each refused vote below uses the next one.
	// Same account with a second invite; a used invite; a stolen public key.
	mustPanic(t, "already voted", func() { vote(0, 2, fxInv2, fxProof2, fxBobInvite2, fxPubC, 1, fxBobAgain) })
	mustPanic(t, "already used", func() { vote(0, 1, fxInv1, fxProof1, fxCarolInvite, fxPubD, 0, fxCarolSteal) })
	mustPanic(t, "did not sign", func() { vote(1, 2, fxInv2, fxProof2, fxBobInvite2, fxPubD, 0, fxCarolSteal) })
	mustPanic(t, "did not sign", func() { vote(1, 4, fxInv4, fxProof4, fxCarolSelf, fxPubD, 1, fxCarolVote1) })
	mustPanic(t, "did not sign", func() { vote(1, 4, fxInv4, fxProof4, fxCarolOtherVote, fxPubD, 2, fxCarolVote2) })
	vote(1, 4, fxInv4, fxProof4, fxCarolInvite, fxPubD, 3, fxCarolVote3)
	if !org.HasVoted(1, fxBobID) || org.HasVoted(1, fxAliceID) || !org.InviteUsed(1, 4) || org.InviteUsed(1, 0) {
		t.Fatal("state")
	}
	if s := org.JSON(1); !strings.Contains(s, `"counts":[1,1],"invites":5`) || !strings.Contains(s, `"open":true`) {
		t.Fatal(s)
	}

	// An organiser has at most three open votes; closed ones free the slot.
	create("Acme Ltd", "Q1?", "Yes|No", fxRoot, 5, 3600, 1, fxCreate1)
	create("Acme Ltd", "Q2?", "Yes|No", fxRoot, 5, 3600, 2, fxCreate2)
	mustPanic(t, "at most 3", func() { create("Acme Ltd", "Q3?", "Yes|No", fxRoot, 5, 3600, 3, fxCreate3) })
	if org.OpenBy(fxAliceID) != 3 || org.Count() != 3 {
		t.Fatal("OpenBy")
	}
	setTime(fxNow + 3600)
	mustPanic(t, "closed", func() { vote(0, 2, fxInv2, fxProof2, fxBobInvite2, fxPubC, 1, fxBobAgain) })
	if org.OpenBy(fxAliceID) != 0 || !strings.Contains(org.Render(""), "2 of 5 invites used") {
		t.Fatal(org.Render(""))
	}
}

func TestInvited(t *testing.T) {
	root, _ := hex.DecodeString(fxRoot)
	for i, c := range [][2]string{{fxInv0, fxProof0}, {fxInv1, fxProof1}, {fxInv2, fxProof2}, {fxInv3, fxProof3}, {fxInv4, fxProof4}} {
		pub, _ := hex.DecodeString(c[0])
		if !org.Invited(root, 5, i, pub, c[1]) {
			t.Fatalf("invite %d refused", i)
		}
		if org.Invited(root, i, i, pub, c[1]) || org.Invited(root, 5, i+8, pub, c[1]) || org.Invited(root, 5, -1, pub, c[1]) {
			t.Fatalf("invite %d accepted out of range", i)
		}
	}
}

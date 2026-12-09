package lab_test

import (
	"strings"
	"testing"

	"gno.land/r/nym-totient000/totient/lab"
)

func TestEveryAttackIsRefused(cur realm, t *testing.T) {
	ctx := testing.GetContext()
	ctx.ChainID = "onyx-1"
	testing.SetContext(ctx)
	testing.SetRealm(testing.NewUserRealm("g1w3hhg6t9de6z6um5wfskuem9wghzut3w8yluyd"))

	if got := lab.TryAttack(cross(cur), 0); got != "accepted" {
		t.Fatalf("control token: %s", got)
	}
	for id := 1; id < lab.Count(); id++ {
		got := lab.TryAttack(cross(cur), id)
		if !strings.HasPrefix(got, "rejected: ") {
			t.Fatalf("attack %d was accepted", id)
		}
		t.Logf("%2d %s", id, got)
	}
	j := lab.JSON()
	if strings.Contains(j, `"ok":false`) || strings.Contains(j, `"ok":null`) || !strings.Contains(j, `"forgeries":0`) {
		t.Fatalf("lab JSON:\n%s", j)
	}
	if !strings.Contains(lab.Render(""), "Forgeries accepted: **0**") {
		t.Fatal("render")
	}

	// On another chain even the control is refused: the nonce binds onyx-1.
	ctx.ChainID = "dev"
	testing.SetContext(ctx)
	if got := lab.Evaluate(0); !strings.Contains(got, "nonce") {
		t.Fatalf("control on another chain: %s", got)
	}
}

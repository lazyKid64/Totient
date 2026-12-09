package probe

import (
	"strings"
	"testing"
)

func TestProbe(cur realm, t *testing.T) {
	if got := ProbeRS256(cross(cur)); got != "ok" {
		t.Fatalf("ProbeRS256 = %q", got)
	}
	if got := ProbeTampered(cross(cur)); !strings.HasPrefix(got, "rejected: ") {
		t.Fatalf("ProbeTampered = %q", got)
	}
	if !strings.Contains(Render(""), "Runs: 1") {
		t.Fatalf("Render: %s", Render(""))
	}
}

package totient

import (
	"strings"
	"testing"
)

func TestStat(t *testing.T) {
	page := "| | |\n| --- | --- |\n| Logins | 12 |\n| Identities | 7 |\n"
	if got := stat(page, "Logins"); got != 12 {
		t.Fatalf("Logins = %d", got)
	}
	if got := stat(page, "Identities"); got != 7 {
		t.Fatalf("Identities = %d", got)
	}
	if got := stat(page, "Missing"); got != 0 {
		t.Fatalf("Missing = %d", got)
	}
}

func TestRender(t *testing.T) {
	out := Render("")
	for _, want := range []string{"# Totient", "Sign in with Google", "Attack Lab", "/r/nym-totient000/totient/v2"} {
		if !strings.Contains(out, want) {
			t.Fatalf("Render is missing %q", want)
		}
	}
}

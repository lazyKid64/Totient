package github

import (
	"encoding/hex"
	"strings"
	"testing"
)

func mod(s string) []byte {
	b, err := hex.DecodeString(s)
	if err != nil {
		panic(err)
	}
	return b
}

func verify(raw, aud string, now int64) (Run, error) {
	t, err := Parse(raw)
	if err != nil {
		return Run{}, err
	}
	return t.Verify(mod(fxModulus), aud, now)
}

// A token GitHub itself signed, under GitHub's published key.
func TestRealToken(t *testing.T) {
	tok, err := Parse(fxRealToken)
	if err != nil {
		t.Fatal(err)
	}
	r, err := tok.Verify(mod(fxRealModulus), "totient-test-vector", fxRealIat+5)
	if err != nil {
		t.Fatal(err)
	}
	if r.Repository != "lazyKid64/Totient" || r.RepositoryID != "1489080905" || r.Event != "push" ||
		r.Ref != "refs/heads/feat/org-and-github" || len(r.SHA) != 40 || r.ID == "" {
		t.Fatalf("run %v", r)
	}
	if _, err := tok.Verify(mod(fxRealModulus), "totient-test-vector", fxRealIat+300); err != ErrTime {
		t.Fatalf("expired: %v", err)
	}
	// One changed character anywhere in the payload breaks the signature.
	p := strings.Split(fxRealToken, ".")
	swap := "A"
	if p[1][40] == 'A' {
		swap = "B"
	}
	forged, err := Parse(p[0] + "." + p[1][:40] + swap + p[1][41:] + "." + p[2])
	if err == nil {
		_, err = forged.Verify(mod(fxRealModulus), "totient-test-vector", fxRealIat+5)
	}
	if err == nil {
		t.Fatal("forged token accepted")
	}
}

func TestRules(t *testing.T) {
	if r, err := verify(fxGood, fxAud, fxNow); err != nil || r.RepositoryID != "1001" || r.OwnerID != "77" {
		t.Fatalf("good token: %v %v", r, err)
	}
	for _, c := range []struct {
		name, raw, aud string
		want           error
	}{
		{"wrong audience", fxGood, fxAud + "x", ErrAudience},
		{"empty audience", fxGood, "", ErrAudience},
		{"other issuer", fxIssuer, fxAud, ErrIssuer},
		{"expired", fxExpired, fxAud, ErrTime},
		{"issued in the future", fxFuture, fxAud, ErrTime},
		{"not valid yet", fxNbf, fxAud, ErrTime},
		{"lives too long", fxLong, fxAud, ErrTime},
		{"no nbf", fxNoNbf, fxAud, ErrTime},
		{"exp is a string", fxStrExp, fxAud, ErrTime},
		{"pull request", fxPR, fxAud, ErrUntrusted},
		{"pull_request_target", fxPRTarget, fxAud, ErrUntrusted},
		{"no commit", fxNoSHA, fxAud, ErrClaims},
		{"escaped repository", fxEscapedRepo, fxAud, ErrClaims},
		{"alg none", fxNone, fxAud, ErrHeader},
		{"alg HS256", fxHS, fxAud, ErrHeader},
		{"crit header", fxCrit, fxAud, ErrHeader},
		{"duplicate claim", fxDup, fxAud, ErrFormat},
		{"nested claim", fxNested, fxAud, ErrFormat},
		{"list claim", fxAudList, fxAud, ErrFormat},
		{"trailing bytes", fxTrailing, fxAud, ErrFormat},
		{"two parts", "a.b", fxAud, ErrFormat},
		{"padding", fxGood + "=", fxAud, ErrFormat},
		{"line break", fxGood + "\n", fxAud, ErrFormat},
		{"too long", fxGood + strings.Repeat("A", MaxToken), fxAud, ErrFormat},
	} {
		if _, err := verify(c.raw, c.aud, fxNow); err != c.want {
			t.Errorf("%s: got %v, want %v", c.name, err, c.want)
		}
	}
	if _, err := verify(fxOtherKey, fxAud, fxNow); err == nil {
		t.Error("token signed by another key accepted")
	}
}

func TestObject(t *testing.T) {
	for _, s := range []string{"", "{", "{}", "[]", `{"a"}`, `{"a":}`, `{"a":1,}`, `{"a":01}`, `{"a":1.5}`, `{"a":-0}`, `{"a":tru}`, `{"a\u0062":1}`, "{\"a\":\"\n\"}", `{"a":"b`, `{"a":"b\`, `{"a":99999999999999999999}`} {
		if _, err := object([]byte(s)); err == nil {
			t.Errorf("accepted %q", s)
		}
	}
	m, err := object([]byte(` { "a" : "x" , "b" : -5 , "c" : null , "d" : "q\"z" } `))
	if err != nil || m["a"].str != "x" || m["b"].num != -5 || m["d"].str != "" {
		t.Fatalf("%v %v", m, err)
	}
}

package jwt

import (
	"encoding/hex"
	"testing"

	"gno.land/p/nym-totient000/rs256"
)

var errByName = map[string]error{
	"ErrTooLong": ErrTooLong, "ErrSegments": ErrSegments, "ErrBase64": ErrBase64,
	"ErrHeaderAlg": ErrHeaderAlg, "ErrHeaderKid": ErrHeaderKid, "ErrHeaderTyp": ErrHeaderTyp,
	"ErrHeaderField": ErrHeaderField, "ErrJSON": ErrJSON, "ErrJSONDepth": ErrJSONDepth,
	"ErrDuplicateKey": ErrDuplicateKey, "ErrUTF8": ErrUTF8, "ErrIssuer": ErrIssuer,
	"ErrAudience": ErrAudience, "ErrAuthorizedParty": ErrAuthorizedParty,
	"ErrTimeClaims": ErrTimeClaims, "ErrExpired": ErrExpired,
	"ErrIssuedInFuture": ErrIssuedInFuture, "ErrLifetime": ErrLifetime,
	"ErrSubject": ErrSubject, "ErrNonce": ErrNonce,
	"ErrBadSignature": rs256.ErrBadSignature, "ErrSignatureLength": rs256.ErrSignatureLength,
}

func sessionPub() []byte {
	b := make([]byte, 32)
	for i := range b {
		b[i] = byte(i)
	}
	return b
}

// check runs the full pipeline a realm runs: parse, verify, claims.
func check(raw string, n []byte) (*Token, error) {
	tok, err := Parse(raw)
	if err != nil {
		return nil, err
	}
	if err := tok.VerifySignature(n); err != nil {
		return nil, err
	}
	want := Nonce(testChainID, testRealm, sessionPub(), testSessionExp)
	if err := tok.CheckClaims(testClientID, testNow, want); err != nil {
		return nil, err
	}
	return tok, nil
}

func TestTokenCases(t *testing.T) {
	n, _ := hex.DecodeString(testModulus)
	for _, c := range tokenCases {
		_, err := check(c.token, n)
		if c.err == "" {
			if err != nil {
				t.Errorf("%s: want ok, got %v", c.name, err)
			}
			continue
		}
		want, ok := errByName[c.err]
		if !ok {
			t.Fatalf("%s: unknown error name %s", c.name, c.err)
		}
		if err != want {
			t.Errorf("%s: want %v, got %v", c.name, want, err)
		}
	}
}

// Cross-implementation check: the Python generator and this package must
// derive the same nonce, or real sign-ins would never match.
func TestNonceMatchesGenerator(t *testing.T) {
	if got := Nonce(testChainID, testRealm, sessionPub(), testSessionExp); got != testNonce {
		t.Fatalf("nonce %s, generator %s", got, testNonce)
	}
}

func TestIdentityStable(t *testing.T) {
	n, _ := hex.DecodeString(testModulus)
	a, err := check(tokenCases[0].token, n)
	if err != nil {
		t.Fatal(err)
	}
	b, err := check(tokenCases[1].token, n) // same sub, other issuer spelling
	if err != nil {
		t.Fatal(err)
	}
	if a.Identity() != b.Identity() {
		t.Fatal("identity depends on the issuer spelling")
	}
}

func TestBase64Canonical(t *testing.T) {
	for _, s := range []string{"QQ", "QUI", "QUJD", ""} {
		if _, err := decodeSegment(s); err != nil {
			t.Errorf("%q rejected: %v", s, err)
		}
	}
	// "QR" and "QUJ" carry non-zero unused bits; "Q" has an impossible length.
	for _, s := range []string{"QR", "QUJ", "Q", "QQ==", "Q+", "Q/", "Q Q"} {
		if _, err := decodeSegment(s); err != ErrBase64 {
			t.Errorf("%q: want ErrBase64, got %v", s, err)
		}
	}
	for _, s := range []string{"", "f", "fo", "foo", "foob", "fooba", "foobar"} {
		got, err := decodeSegment(encodeSegment([]byte(s)))
		if err != nil || string(got) != s {
			t.Errorf("round trip %q: %q %v", s, got, err)
		}
	}
}

func TestJSONStrings(t *testing.T) {
	ok := map[string]string{
		`{"k":"a\"b\\c\/d\n"}`: "a\"b\\c/d\n",
		`{"k":"é中"}`:           "é中",
		`{"k":"😀"}`:            "😀",
		`{"k":"é"}`:            "é",
		`{ "k" : "x" }`:        "x",
	}
	for in, want := range ok {
		m, err := parseObject([]byte(in))
		if err != nil || m["k"].Str != want {
			t.Errorf("%s: got %q %v", in, m["k"].Str, err)
		}
	}
	bad := []string{`{"k":"\x"}`, `{"k":"\u12"}`, `{"k":"\udc00"}`, `{"k":"\ud800x"}`,
		"{\"k\":\"\xe0\x80\x80\"}", "{\"k\":\"\xed\xa0\x80\"}", `{"k":"abc}`, `{"k":1,}`, `{,}`, `{"k"}`, `{"k":tru}`, ``, `{"k":-}`, `{"k":1.}`, `{"k":1e}`}
	for _, in := range bad {
		if _, err := parseObject([]byte(in)); err == nil {
			t.Errorf("%q accepted", in)
		}
	}
}

func TestJSONNumbers(t *testing.T) {
	m, err := parseObject([]byte(`{"a":0,"b":-12,"c":9223372036854775807,"d":9223372036854775808,"e":1.5,"f":1e3}`))
	if err != nil {
		t.Fatal(err)
	}
	if m["a"].Kind != KindInt || m["b"].Int != -12 || m["c"].Int != 9223372036854775807 {
		t.Errorf("ints: %v %v %v", m["a"], m["b"], m["c"])
	}
	for _, k := range []string{"d", "e", "f"} {
		if m[k].Kind != KindNumber {
			t.Errorf("%s: want KindNumber, got %d", k, m[k].Kind)
		}
	}
}

func TestDepthLimit(t *testing.T) {
	if _, err := parseObject([]byte(`{"a":{"b":{"c":{}}}}`)); err != nil {
		t.Errorf("depth 4 rejected: %v", err)
	}
	if _, err := parseObject([]byte(`{"a":{"b":{"c":{"d":{}}}}}`)); err != ErrJSONDepth {
		t.Errorf("depth 5: %v", err)
	}
}

// Gas probe: the full pipeline on one real-size token.
func TestGasProbeFullCheck(t *testing.T) {
	n, _ := hex.DecodeString(testModulus)
	if _, err := check(tokenCases[0].token, n); err != nil {
		t.Fatal(err)
	}
}

func TestGasProbeBaseline(t *testing.T) {
	n, _ := hex.DecodeString(testModulus)
	_ = n
	_ = tokenCases[0].token
}

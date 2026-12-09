package rs256

import (
	"crypto/sha256"
	"encoding/hex"
	"testing"
)

type wycheproofCase struct {
	id                int
	want              bool
	modulus, exponent string
	msg, sig          string
}

type ownCase struct {
	name     string
	want     bool
	msg, sig string
}

func mustHex(t *testing.T, s string) []byte {
	b, err := hex.DecodeString(s)
	if err != nil {
		t.Fatalf("bad hex: %v", err)
	}
	return b
}

// Rules 7-9 against all 259 Wycheproof cases, run through the RSA core with
// each group's own exponent (two groups use e = 3).
func TestWycheproof(t *testing.T) {
	if len(wycheproofCases) != 259 {
		t.Fatalf("want 259 Wycheproof cases, got %d", len(wycheproofCases))
	}
	accepted := 0
	for _, c := range wycheproofCases {
		n := mustHex(t, c.modulus)
		if err := CheckModulus(n); err != nil {
			t.Fatalf("tc %d: modulus: %v", c.id, err)
		}
		digest := sha256.Sum256(mustHex(t, c.msg))
		err := verify(n, mustHex(t, c.exponent), digest[:], mustHex(t, c.sig))
		if c.want && err != nil {
			t.Errorf("tc %d: valid signature rejected: %v", c.id, err)
		}
		if !c.want && err == nil {
			t.Errorf("tc %d: invalid signature accepted", c.id)
		}
		if err == nil {
			accepted++
		}
	}
	if accepted != 9 {
		t.Errorf("want exactly 9 accepted Wycheproof cases, got %d", accepted)
	}
}

// The public API on a fresh e = 65537 key: valid signatures, tampering, and
// raw-RSA forgeries that only rule 9 can catch.
func TestOwnKey(t *testing.T) {
	n := mustHex(t, ownModulus)
	for _, c := range ownCases {
		err := Verify(n, mustHex(t, c.msg), mustHex(t, c.sig))
		if c.want && err != nil {
			t.Errorf("%s: rejected: %v", c.name, err)
		}
		if !c.want && err == nil {
			t.Errorf("%s: accepted", c.name)
		}
	}
}

// Rule 6: modulus shape.
func TestCheckModulus(t *testing.T) {
	good := mustHex(t, ownModulus)
	cases := []struct {
		name string
		n    []byte
		want error
	}{
		{"good", good, nil},
		{"short", good[1:], ErrModulusLength},
		{"long", append([]byte{0}, good...), ErrModulusLength},
		{"empty", nil, ErrModulusLength},
		{"top bit clear", withByte(good, 0, good[0]&0x7f), ErrModulusTopBit},
		{"even", withByte(good, 255, good[255]&0xfe), ErrModulusEven},
	}
	for _, c := range cases {
		if got := CheckModulus(c.n); got != c.want {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
		}
	}
}

// Rules 7 and 8: signature and digest shape, checked before any RSA work.
func TestShapeErrors(t *testing.T) {
	n := mustHex(t, ownModulus)
	digest := make([]byte, 32)
	sig := make([]byte, 256)
	if got := VerifyDigest(n, digest[:31], sig); got != ErrDigestLength {
		t.Errorf("short digest: got %v", got)
	}
	if got := VerifyDigest(n, digest, sig[:255]); got != ErrSignatureLength {
		t.Errorf("short signature: got %v", got)
	}
	if got := VerifyDigest(n, digest, append(sig, 0)); got != ErrSignatureLength {
		t.Errorf("long signature: got %v", got)
	}
	if got := VerifyDigest(n, digest, n); got != ErrSignatureRange {
		t.Errorf("s = n: got %v", got)
	}
	big := make([]byte, 256)
	for i := range big {
		big[i] = 0xff
	}
	if got := VerifyDigest(n, digest, big); got != ErrSignatureRange {
		t.Errorf("s > n: got %v", got)
	}
}

// The encoding is exactly the RFC 8017 block for SHA-256.
func TestEncode(t *testing.T) {
	digest := make([]byte, 32)
	for i := range digest {
		digest[i] = byte(i)
	}
	em := encode(digest)
	// 00 01, then 202 bytes of FF (indexes 2..203), then 00 at 204.
	if len(em) != 256 || em[0] != 0 || em[1] != 1 || em[204] != 0 {
		t.Fatalf("bad header: % x", em[:4])
	}
	for i := 2; i < 204; i++ {
		if em[i] != 0xff {
			t.Fatalf("padding byte %d is %x", i, em[i])
		}
	}
	if hex.EncodeToString(em[205:224]) != "3031300d060960864801650304020105000420" {
		t.Fatalf("bad DigestInfo: %x", em[205:224])
	}
	if !equal(em[224:], digest) {
		t.Fatal("digest not at the end")
	}
}

func withByte(b []byte, i int, v byte) []byte {
	c := make([]byte, len(b))
	copy(c, b)
	c[i] = v
	return c
}

// Gas probes: the same inputs decoded in both, so the difference between the
// two reported GAS lines is the cost of one Verify call.
func TestGasProbeDecodeOnly(t *testing.T) {
	c := ownCases[0]
	_ = mustHex(t, ownModulus)
	_ = mustHex(t, c.msg)
	_ = mustHex(t, c.sig)
}

func TestGasProbeVerify(t *testing.T) {
	c := ownCases[0]
	n := mustHex(t, ownModulus)
	msg := mustHex(t, c.msg)
	sig := mustHex(t, c.sig)
	if err := Verify(n, msg, sig); err != nil {
		t.Fatal(err)
	}
}

// Command jwkshex prints Google's current RS256 signing keys as "kid hex"
// lines, the form keys.ProposeKey takes. It refuses anything that is not a
// 2048-bit RS256 key with exponent 65537.
//
//	go run ./tools/jwkshex
package main

import (
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"time"
)

const certsURL = "https://www.googleapis.com/oauth2/v3/certs"

type jwks struct {
	Keys []struct {
		Kid, Kty, Alg, Use, N, E string
	}
}

func main() {
	c := &http.Client{Timeout: 15 * time.Second}
	resp, err := c.Get(certsURL)
	if err != nil {
		fail(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		fail(fmt.Errorf("%s: HTTP %d", certsURL, resp.StatusCode))
	}
	var set jwks
	if err := json.NewDecoder(resp.Body).Decode(&set); err != nil {
		fail(err)
	}
	if len(set.Keys) == 0 {
		fail(fmt.Errorf("no keys in %s", certsURL))
	}
	for _, k := range set.Keys {
		if k.Kty != "RSA" || k.Alg != "RS256" || k.E != "AQAB" {
			fail(fmt.Errorf("key %s is not RS256 with e=65537", k.Kid))
		}
		n, err := base64.RawURLEncoding.DecodeString(k.N)
		if err != nil || len(n) != 256 || n[0]&0x80 == 0 || n[255]&1 == 0 {
			fail(fmt.Errorf("key %s does not have a 2048-bit odd modulus", k.Kid))
		}
		fmt.Println(k.Kid, hex.EncodeToString(n))
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "jwkshex:", err)
	os.Exit(1)
}

// Package github checks the identity tokens GitHub signs for GitHub Actions
// runs: RS256 JWTs that say which repository, branch and commit a run came
// from. It holds no keys and no state. A realm supplies GitHub's modulus for
// Token.KeyID and the audience it expects, and must refuse a reused Run.ID.
package github

import (
	"encoding/base64"
	"errors"
	"strconv"
	"strings"

	"gno.land/p/nym-totient000/rs256"
)

const (
	Issuer = "https://token.actions.githubusercontent.com"
	// MaxToken bounds a raw token. Real ones are about 2 KB.
	MaxToken = 4096
	// MaxLifetime bounds exp-iat. GitHub uses 5 minutes.
	MaxLifetime int64 = 3600
	// ClockSkew is how far ahead of the block time iat and nbf may be.
	ClockSkew int64 = 30
)

var (
	ErrFormat    = errors.New("github: malformed token")
	ErrHeader    = errors.New("github: token must be an RS256 JWT with a kid")
	ErrIssuer    = errors.New("github: token was not issued by GitHub Actions")
	ErrAudience  = errors.New("github: token was made for a different action, realm or chain")
	ErrTime      = errors.New("github: token is expired or not valid yet")
	ErrClaims    = errors.New("github: token lacks a required claim")
	ErrUntrusted = errors.New("github: only push, release, schedule and workflow_dispatch runs are accepted")
)

// Run is what a checked token proves. Names can be reused by somebody else
// after a rename, so compare RepositoryID and OwnerID, not names.
type Run struct {
	ID           string // jti: unique per token
	Repository   string // owner/name
	RepositoryID string
	OwnerID      string
	Actor        string
	Event        string
	Ref          string // refs/heads/main
	SHA          string // commit
	Workflow     string // owner/name/.github/workflows/file.yml@ref
	RunID        string
	Expires      int64
}

// Token is a parsed token. Nothing in it is trusted until Verify returns nil.
type Token struct {
	KeyID  string
	signed []byte
	sig    []byte
	claims map[string]value
}

// Parse splits and decodes raw without checking the signature.
func Parse(raw string) (*Token, error) {
	if len(raw) > MaxToken {
		return nil, ErrFormat
	}
	parts := strings.Split(raw, ".")
	if len(parts) != 3 {
		return nil, ErrFormat
	}
	var dec [3][]byte
	for i, p := range parts {
		b, err := decode(p)
		if err != nil {
			return nil, err
		}
		dec[i] = b
	}
	h, err := object(dec[0])
	if err != nil {
		return nil, err
	}
	for _, f := range []string{"crit", "jku", "jwk", "x5u", "zip", "enc"} {
		if _, ok := h[f]; ok {
			return nil, ErrHeader
		}
	}
	kid := h["kid"].str
	if h["alg"].str != "RS256" || h["typ"].str != "JWT" || kid == "" || len(kid) > 128 {
		return nil, ErrHeader
	}
	c, err := object(dec[1])
	if err != nil {
		return nil, err
	}
	return &Token{KeyID: kid, signed: []byte(parts[0] + "." + parts[1]), sig: dec[2], claims: c}, nil
}

// Verify checks the signature under modulus, the issuer, the audience, the
// times against now (Unix seconds) and the event, and returns the run.
//
// Pull request events are refused: their workflow can run on code from
// somebody outside the repository.
func (t *Token) Verify(modulus []byte, audience string, now int64) (Run, error) {
	if err := rs256.Verify(modulus, t.signed, t.sig); err != nil {
		return Run{}, err
	}
	c := t.claims
	if c["iss"].str != Issuer {
		return Run{}, ErrIssuer
	}
	if audience == "" || c["aud"].str != audience {
		return Run{}, ErrAudience
	}
	iat, exp, nbf := c["iat"], c["exp"], c["nbf"]
	if !iat.isInt || !exp.isInt || !nbf.isInt || iat.num < 0 || exp.num < iat.num ||
		exp.num-iat.num > MaxLifetime || now >= exp.num || iat.num > now+ClockSkew || nbf.num > now+ClockSkew {
		return Run{}, ErrTime
	}
	r := Run{
		ID:           c["jti"].str,
		Repository:   c["repository"].str,
		RepositoryID: c["repository_id"].str,
		OwnerID:      c["repository_owner_id"].str,
		Actor:        c["actor"].str,
		Event:        c["event_name"].str,
		Ref:          c["ref"].str,
		SHA:          c["sha"].str,
		Workflow:     c["workflow_ref"].str,
		RunID:        c["run_id"].str,
		Expires:      exp.num,
	}
	for _, s := range []string{r.ID, r.Repository, r.RepositoryID, r.OwnerID, r.Actor, r.Ref, r.SHA, r.Workflow, r.RunID} {
		if s == "" || len(s) > 512 {
			return Run{}, ErrClaims
		}
	}
	switch r.Event {
	case "push", "release", "schedule", "workflow_dispatch":
		return r, nil
	}
	return Run{}, ErrUntrusted
}

// decode is strict base64url: no padding, no line breaks, no stray bits.
func decode(s string) ([]byte, error) {
	if s == "" || strings.ContainsAny(s, "\r\n") {
		return nil, ErrFormat
	}
	b, err := base64.RawURLEncoding.Strict().DecodeString(s)
	if err != nil {
		return nil, ErrFormat
	}
	return b, nil
}

// value is a member of a flat JSON object. A string with an escape keeps an
// empty str, so a required claim that needs one is refused, never guessed.
type value struct {
	str   string
	num   int64
	isInt bool
}

// object parses b as one flat JSON object. Nested values, duplicate names,
// control characters and trailing bytes are refused.
func object(b []byte) (map[string]value, error) {
	m := map[string]value{}
	i := space(b, 0)
	if i >= len(b) || b[i] != '{' {
		return nil, ErrFormat
	}
	i = space(b, i+1)
	for {
		name, plain, j := text(b, i)
		if j < 0 || !plain {
			return nil, ErrFormat
		}
		if _, dup := m[name]; dup {
			return nil, ErrFormat
		}
		j = space(b, j)
		if j >= len(b) || b[j] != ':' {
			return nil, ErrFormat
		}
		i = space(b, j+1)
		var v value
		if i < len(b) && b[i] == '"' {
			s, ok, end := text(b, i)
			if end < 0 {
				return nil, ErrFormat
			}
			if ok {
				v.str = s
			}
			i = end
		} else {
			end := i
			for end < len(b) && (b[end] == '-' || (b[end] >= '0' && b[end] <= '9') || (b[end] >= 'a' && b[end] <= 'z')) {
				end++
			}
			switch lit := string(b[i:end]); lit {
			case "true", "false", "null":
			default:
				n, err := strconv.ParseInt(lit, 10, 64)
				if err != nil || strconv.FormatInt(n, 10) != lit {
					return nil, ErrFormat
				}
				v.num, v.isInt = n, true
			}
			i = end
		}
		m[name] = v
		i = space(b, i)
		if i >= len(b) {
			return nil, ErrFormat
		}
		if b[i] == '}' {
			if space(b, i+1) != len(b) {
				return nil, ErrFormat
			}
			return m, nil
		}
		if b[i] != ',' {
			return nil, ErrFormat
		}
		i = space(b, i+1)
	}
}

// text reads the JSON string at b[i]. plain is false if it has an escape.
// end is the index after the closing quote, or -1.
func text(b []byte, i int) (s string, plain bool, end int) {
	if i >= len(b) || b[i] != '"' {
		return "", false, -1
	}
	plain = true
	for j := i + 1; j < len(b); j++ {
		switch c := b[j]; {
		case c == '"':
			return string(b[i+1 : j]), plain, j + 1
		case c == '\\':
			plain = false
			j++
		case c < 0x20:
			return "", false, -1
		}
	}
	return "", false, -1
}

func space(b []byte, i int) int {
	for i < len(b) && (b[i] == ' ' || b[i] == '\t' || b[i] == '\n' || b[i] == '\r') {
		i++
	}
	return i
}

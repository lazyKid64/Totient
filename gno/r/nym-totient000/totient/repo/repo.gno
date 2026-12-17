// Package repo lets a GitHub repository act on chain without a private key.
// GitHub signs a short-lived token for each Actions run; this realm checks the
// RSA signature itself and tells the calling realm which repository, branch
// and commit the run came from.
//
//	Authorize(token, action) -> github.Run   (for other realms)
//	Release(token, name, digest)             (records a build, once per name)
//
// The token's audience must be Audience(callingRealm, action), so a token
// works for one action, in one realm, on one chain, once.
package repo

import (
	"chain"
	"chain/runtime"
	"encoding/hex"
	"strconv"
	"strings"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/markdown/sanitize/v0"
	"gno.land/p/nym-totient000/github"
)

// Build is a recorded release: this file came from this commit.
type Build struct {
	Repository   string
	RepositoryID string
	Name         string
	Digest       string // SHA-256 of the released file, hex
	Ref          string
	SHA          string
	Workflow     string
	RunID        string
	Time         int64
}

var (
	used   avl.Tree // expiry + token ID -> true, until the token expires
	byName avl.Tree // repository ID + "/" + name -> *Build
	builds []*Build
)

// Audience is the audience a workflow must ask GitHub for. caller is the path
// of the realm that will call Authorize, or "" for a direct call and Release.
func Audience(caller, action string) string {
	return "totient-repo|" + runtime.ChainID() + "|" + caller + "|" + action
}

// Authorize checks a GitHub Actions token made for action and returns the run
// it proves. Callers should compare RepositoryID, and Ref if only one branch
// may act.
func Authorize(cur realm, token, action string) github.Run {
	if strings.HasPrefix(action, "totient:") {
		panic("repo: actions starting with \"totient:\" are reserved")
	}
	return authorize(cur.Previous().PkgPath(), token, action)
}

func authorize(caller, token, action string) github.Run {
	if action == "" || len(action) > 256 {
		panic("repo: action must be 1 to 256 bytes")
	}
	t, err := github.Parse(token)
	check(err)
	now := time.Now().Unix()
	run, err := t.Verify(modulus(t.KeyID, now), Audience(caller, action), now)
	check(err)
	id := pad(run.Expires) + ":" + run.ID
	if used.Has(id) {
		panic("repo: token already used")
	}
	prune(now)
	used.Set(id, true)
	chain.Emit("RepoAuthorized", "repository", run.Repository, "repositoryID", run.RepositoryID,
		"ref", run.Ref, "sha", run.SHA, "run", run.RunID, "caller", caller)
	return run
}

// ReleaseAction is the action a workflow signs to record a release.
func ReleaseAction(name, digest string) string {
	return "totient:release:" + name + ":" + digest
}

// Release records that the file with SHA-256 digest was released as name by
// the repository and commit in token. Anyone may send it. A name is recorded
// once per repository and never changes.
func Release(cur realm, token, name, digest string) int {
	if !validName(name) {
		panic("repo: name must be 1 to 64 letters, digits, dots, dashes or underscores")
	}
	if b, err := hex.DecodeString(digest); err != nil || len(b) != 32 || strings.ToLower(digest) != digest {
		panic("repo: digest must be a SHA-256 in lowercase hex")
	}
	run := authorize("", token, ReleaseAction(name, digest))
	key := run.RepositoryID + "/" + name
	if byName.Has(key) {
		panic("repo: this repository already released " + name)
	}
	b := &Build{
		Repository: run.Repository, RepositoryID: run.RepositoryID, Name: name, Digest: digest,
		Ref: run.Ref, SHA: run.SHA, Workflow: run.Workflow, RunID: run.RunID, Time: time.Now().Unix(),
	}
	byName.Set(key, b)
	builds = append(builds, b)
	chain.Emit("Released", "repository", run.Repository, "name", name, "digest", digest, "sha", run.SHA)
	return len(builds)
}

// Find returns the release name of a repository, by GitHub's repository ID.
func Find(repositoryID, name string) (Build, bool) {
	v := byName.Get(repositoryID + "/" + name)
	if v == nil {
		return Build{}, false
	}
	return *(v.(*Build)), true
}

// Count is the number of recorded releases.
func Count() int { return len(builds) }

// JSON lists the newest releases, up to limit (at most 50).
func JSON(limit int) string {
	if limit < 1 || limit > 50 {
		limit = 50
	}
	out := "["
	for i := len(builds) - 1; i >= 0 && len(builds)-i <= limit; i-- {
		b := builds[i]
		if len(out) > 1 {
			out += ","
		}
		out += `{"repository":` + strconv.Quote(b.Repository) + `,"repositoryID":` + strconv.Quote(b.RepositoryID) +
			`,"name":` + strconv.Quote(b.Name) + `,"digest":"` + b.Digest + `","ref":` + strconv.QuoteToASCII(b.Ref) +
			`,"sha":` + strconv.Quote(b.SHA) + `,"run":` + strconv.Quote(b.RunID) + `,"time":` + strconv.FormatInt(b.Time, 10) + `}`
	}
	return out + "]"
}

// Render lists the newest releases.
func Render(_ string) string {
	out := "# Totient repo identity\n\nA GitHub repository can act here with no private key. This realm checks GitHub's own " +
		"signature on each run, then records which commit a release came from.\n\n"
	if len(builds) == 0 {
		return out + "No releases yet.\n"
	}
	out += "| Repository | Release | Branch or tag | Commit | File SHA-256 |\n| --- | --- | --- | --- | --- |\n"
	for i := len(builds) - 1; i >= 0 && len(builds)-i <= 20; i-- {
		b := builds[i]
		out += "| " + sanitize.TableCell(b.Repository) + " | " + sanitize.TableCell(b.Name) + " | " +
			sanitize.TableCell(b.Ref) + " | " + sanitize.TableCell(b.SHA) + " | " + b.Digest + " |\n"
	}
	return out
}

// prune forgets up to 8 tokens that have expired and so can never pass again.
func prune(now int64) {
	var old []string
	used.Iterate("", pad(now+1), func(k string, _ any) bool {
		old = append(old, k)
		return len(old) == 8
	})
	for _, k := range old {
		used.Remove(k)
	}
}

func pad(n int64) string {
	s := strconv.FormatInt(n, 10)
	return strings.Repeat("0", 20-len(s)) + s
}

func validName(s string) bool {
	if s == "" || len(s) > 64 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '.' || c == '-' || c == '_') {
			return false
		}
	}
	return true
}

func check(err error) {
	if err != nil {
		panic(err.Error())
	}
}

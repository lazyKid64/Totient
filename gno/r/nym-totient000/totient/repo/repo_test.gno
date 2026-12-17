package repo_test

import (
	"strings"
	"testing"
	"time"

	keys "gno.land/r/nym-totient000/totient/keys/v2"
	"gno.land/r/nym-totient000/totient/repo"
)

const (
	attA     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5zt3w6mdyjr"
	attB     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5yt3w86z2py"
	stranger address = "g1w3hhg6t9de6z6um5wfskuem9wghzut3w8yluyd"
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

func TestRepo(cur realm, t *testing.T) {
	// GitHub's published keys work from the start; nobody else's do.
	if s := repo.KeyStatus("38826b17-6a30-5f9b-b169-8beb8202f723"); s != "active" {
		t.Fatal(s)
	}
	setTime(fxNow)
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "unknown GitHub key", func() { repo.Authorize(cross(cur), fxDeploy, "deploy") })
	mustPanic(t, "not an attester", func() { repo.ApproveKey(cross(cur), "gh-test", fxModulus) })
	mustPanic(t, "not an attester", func() { repo.DisableKey(cross(cur), "gh-test") })

	// A new key needs two attesters and the public delay.
	setTime(fxNow - keys.Delay)
	testing.SetRealm(testing.NewUserRealm(attA))
	mustPanic(t, "already registered", func() { repo.ApproveKey(cross(cur), "38826b17-6a30-5f9b-b169-8beb8202f723", fxModulus) })
	repo.ApproveKey(cross(cur), "gh-test", fxModulus)
	mustPanic(t, "already approved", func() { repo.ApproveKey(cross(cur), "gh-test", strings.ToUpper(fxModulus)) })
	if s := repo.KeyStatus("gh-test"); s != "unknown GitHub key" {
		t.Fatal(s)
	}
	testing.SetRealm(testing.NewUserRealm(attB))
	repo.ApproveKey(cross(cur), "gh-test", fxModulus)
	if s := repo.KeyStatus("gh-test"); !strings.Contains(s, "public delay") {
		t.Fatal(s)
	}
	setTime(fxNow)

	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "different action", func() { repo.Authorize(cross(cur), fxDeploy, "destroy") })
	mustPanic(t, "different action", func() { repo.Authorize(cross(cur), fxOtherChain, "deploy") })
	mustPanic(t, "different action", func() { repo.Authorize(cross(cur), fxOtherRealm, "deploy") })
	mustPanic(t, "different action", func() { repo.Authorize(cross(cur), fxApp, "deploy") })
	mustPanic(t, "reserved", func() { repo.Authorize(cross(cur), fxReserved, "totient:x") })
	if r := repo.Authorize(cross(cur), fxDeploy, "deploy"); r.Repository != "acme/app" || r.Ref != "refs/heads/main" {
		t.Fatalf("%v", r)
	}
	mustPanic(t, "already used", func() { repo.Authorize(cross(cur), fxDeploy, "deploy") })

	// The realm named in the audience, and only it, can use its token.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/acme/app"))
	mustPanic(t, "different action", func() { repo.Authorize(cross(cur), fxDeploy2, "deploy") })
	repo.Authorize(cross(cur), fxApp, "deploy")

	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "name must be", func() { repo.Release(cross(cur), fxRelease, "v1|0", fxDigest) })
	mustPanic(t, "digest must be", func() { repo.Release(cross(cur), fxRelease, "v1.0.0", "abcd") })
	mustPanic(t, "digest must be", func() { repo.Release(cross(cur), fxRelease, "v1.0.0", strings.ToUpper(fxDigest)) })
	mustPanic(t, "different action", func() { repo.Release(cross(cur), fxRelease, "v1.0.1", fxDigest) })
	if n := repo.Release(cross(cur), fxRelease, "v1.0.0", fxDigest); n != 1 {
		t.Fatal(n)
	}
	mustPanic(t, "already released", func() { repo.Release(cross(cur), fxReleaseAgain, "v1.0.0", fxDigest) })
	// Another repository that took over the name is still another repository.
	repo.Release(cross(cur), fxReleaseFork, "v1.0.0", fxDigest)
	b, ok := repo.Find("1001", "v1.0.0")
	if !ok || b.SHA != strings.Repeat("a", 40) || b.Digest != fxDigest {
		t.Fatalf("%v %v", b, ok)
	}
	if _, ok := repo.Find("1001", "v2"); ok || repo.Count() != 2 {
		t.Fatal("Find or Count")
	}
	if s := repo.JSON(1); !strings.Contains(s, `"repositoryID":"2002"`) || strings.Contains(s, `"1001"`) {
		t.Fatal(s)
	}
	if s := repo.Render(""); !strings.Contains(s, fxDigest) {
		t.Fatal(s)
	}

	// Any one attester can stop a key at once.
	testing.SetRealm(testing.NewUserRealm(attA))
	repo.DisableKey(cross(cur), "gh-test")
	mustPanic(t, "was disabled", func() { repo.Authorize(cross(cur), fxDeploy2, "deploy") })
	mustPanic(t, "no such active key", func() { repo.DisableKey(cross(cur), "gh-test") })
}

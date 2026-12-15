package poll_test

import (
	"strconv"
	"strings"
	"testing"
	"time"

	keys "gno.land/r/nym-totient000/totient/keys/v2"
	poll "gno.land/r/nym-totient000/totient/poll/v2"
	totient "gno.land/r/nym-totient000/totient/v2"
)

const (
	attA     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5zt3w6mdyjr"
	attB     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5yt3w86z2py"
	deployer address = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr"
	stranger address = "g1w3hhg6t9de6z6um5wfskuem9wghzut3w8yluyd"
	linkAliceX       = "eyJhbGciOiJSUzI1NiIsImtpZCI6ImsxIiwidHlwIjoiSldUIn0.eyJpc3MiOiJodHRwczovL2FjY291bnRzLmdvb2dsZS5jb20iLCJhenAiOiIxMDc5NzY4MjYzMTAxLTZ0YmlsNnFzbXQ2cmRkNm9qcmNvZjJobXFhb2Q2azhkLmFwcHMuZ29vZ2xldXNlcmNvbnRlbnQuY29tIiwiYXVkIjoiMTA3OTc2ODI2MzEwMS02dGJpbDZxc210NnJkZDZvanJjb2YyaG1xYW9kNms4ZC5hcHBzLmdvb2dsZXVzZXJjb250ZW50LmNvbSIsInN1YiI6IjExMDE2OTQ4NDQ3NDM4NjI3NjMzNCIsImlhdCI6MTc5Njk5OTkwMCwiZXhwIjoxNzk3MDAzNTAwLCJub25jZSI6Inc0Vk95YWtrc1Z4VXhUMmZrUmkwMU1talNQcVJ2ejF1WjhpZ2dKV0JtdU0ifQ.L47E2jhFNbkSDMa9EicVm0pcGxOH4SH0rGFTWJ0BjO4Bh8xLKAIam_zP5zb_zt7nZqesqqZORzrBTYybu_BUVRv-EvXSzOdLvsNO7KDSiY4GSCEXr7meJmMOqzn7ILm5FNb_cDKysZgVZsBrQyk2CBbmM65_Nnqb8zra8TlXOIKGdt6qHdjAw6Ztq-uaeBxJxktNLeZAgmMT0Ljh2KCnoogauJrnqkUkWrcoTQsV1-gOFuy1pMZuossQCt0tnUvyPtacUyHfdPR-tr9QxwZkjCuQA2NAtImMuxxOPY3oVmQEGjs_WcZpzN4pDP9HOkGJZU_LP926z9c415a-W4I82A"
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
	msg := ""
	switch v := r.(type) {
	case string:
		msg = v
	case error:
		msg = v.Error()
	}
	if !strings.Contains(msg, want) {
		t.Fatalf("abort %q, want %q", msg, want)
	}
}

func TestPoll(cur realm, t *testing.T) {
	setTime(fxNow - 2*keys.Delay)
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	setTime(fxNow)
	testing.SetRealm(testing.NewUserRealm(deployer))

	// Creating polls is admin only and validated.
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "not the admin", func() { poll.CreatePoll(cross(cur), "Q?", "a|b", 3600) })
	testing.SetRealm(testing.NewUserRealm(deployer))
	mustPanic(t, "2 to 8 options", func() { poll.CreatePoll(cross(cur), "Q?", "a", 3600) })
	mustPanic(t, "1 to 80", func() { poll.CreatePoll(cross(cur), "Q?", "a| ", 3600) })
	mustPanic(t, "duration", func() { poll.CreatePoll(cross(cur), "Q?", "a|b", 10) })
	mustPanic(t, "control characters", func() { poll.CreatePoll(cross(cur), "Q\x00?", "a|b", 3600) })
	mustPanic(t, "control characters", func() { poll.CreatePoll(cross(cur), "Q\u202e?", "a|b", 3600) })
	if id := poll.CreatePoll(cross(cur), "Best chain?", "Gno|Other", 3600); id != 1 {
		t.Fatalf("poll id %d", id)
	}

	// Alice logs in twice (two devices); Bob once.
	totient.Login(cross(cur), fxTokAliceA, fxPubA, fxSessExp)
	totient.Login(cross(cur), fxTokAliceB, fxPubB, fxSessExp)
	totient.Login(cross(cur), fxTokBobC, fxPubC, fxSessExp)

	mustPanic(t, "no such option", func() { poll.Vote(cross(cur), 1, 2, fxPubA, 0, fxVoteA) })
	mustPanic(t, "no such poll", func() { poll.Vote(cross(cur), 2, 0, fxPubA, 0, fxVoteA) })
	// A vote signed for a different option fails the session signature.
	mustPanic(t, "bad session signature", func() { poll.Vote(cross(cur), 1, 1, fxPubA, 0, fxVoteA) })
	// A signature made for a direct Authorize call cannot be used through the poll.
	mustPanic(t, "bad session signature", func() { poll.Vote(cross(cur), 1, 1, fxPubC, 0, fxVoteCDirect) })

	if id := poll.Vote(cross(cur), 1, 0, fxPubA, 0, fxVoteA); id != fxAliceID {
		t.Fatalf("alice vote id %s", id)
	}
	// Alice's second session is the same Google account: refused.
	mustPanic(t, "already voted", func() { poll.Vote(cross(cur), 1, 1, fxPubB, 0, fxVoteB) })
	poll.Vote(cross(cur), 1, 1, fxPubC, 0, fxVoteC)

	opts, counts := poll.Results(1)
	if len(opts) != 2 || counts[0] != 1 || counts[1] != 1 {
		t.Fatalf("results %v %v", opts, counts)
	}
	if !poll.HasVoted(1, fxAliceID) || !poll.HasVoted(1, fxBobID) {
		t.Fatal("HasVoted")
	}
	if poll.Count() != 1 {
		t.Fatalf("Count %d", poll.Count())
	}
	want := `{"id":1,"question":"Best chain?","options":["Gno","Other"],"counts":[1,1],"closes":` + strconv.FormatInt(fxNow+3600, 10) + `,"open":true}`
	if got := poll.JSON(1); got != want {
		t.Fatalf("JSON:\n%s\nwant\n%s", got, want)
	}

	// Results returns copies.
	counts[0] = 99
	if _, c := poll.Results(1); c[0] != 1 {
		t.Fatal("Results leaked state")
	}

	// Closed polls refuse votes.
	setTime(fxNow + 3600)
	mustPanic(t, "closed", func() { poll.Vote(cross(cur), 1, 1, fxPubB, 0, fxVoteB) })
	if out := poll.Render(""); !strings.Contains(out, "| Gno | 1 |") || !strings.Contains(out, "closed") {
		t.Fatalf("render:\n%s", out)
	}

	// Render escapes markdown in questions and options.
	md := poll.CreatePoll(cross(cur), "[click](https://evil.example)", "a|![x](y)", 3600)
	if out := poll.Render(""); strings.Contains(out, "](https://evil") || strings.Contains(out, "![x](y)") {
		t.Fatalf("render not sanitized:\n%s", out)
	}
	_ = md

	// Admin hand-over needs acceptance.
	poll.TransferAdmin(cross(cur), stranger)
	mustPanic(t, "no admin hand-over", func() { poll.AcceptAdmin(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(stranger))
	poll.AcceptAdmin(cross(cur))
	if poll.Admin() != stranger {
		t.Fatal("admin not handed over")
	}
	testing.SetRealm(testing.NewUserRealm(deployer))
	mustPanic(t, "not the admin", func() { poll.CreatePoll(cross(cur), "Q?", "a|b", 3600) })
	testing.SetRealm(testing.NewUserRealm(stranger))

	// JSON escapes quotes and backslashes, and keeps UTF-8.
	id := poll.CreatePoll(cross(cur), `Say "hi" \ é`, "a|b", 3600)
	if got := poll.JSON(id); !strings.Contains(got, `"question":"Say \"hi\" \\ é"`) || !strings.Contains(got, `"open":true`) {
		t.Fatalf("escaped JSON: %s", got)
	}

	// Linked wallet path shares the same Google identity lock.
	setTime(fxNow)
	mustPanic(t, "not linked", func() { poll.VoteWithWallet(cross(cur), id, 0) })
	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	totient.LinkWallet(cross(cur), linkAliceX, fxPubC, fxSessExp)
	// Alice already voted in poll 1 via her Google session: her linked wallet cannot vote twice.
	mustPanic(t, "already voted", func() { poll.VoteWithWallet(cross(cur), 1, 0) })
	if votedID := poll.VoteWithWallet(cross(cur), id, 1); votedID != fxAliceID {
		t.Fatalf("wallet vote id %s", votedID)
	}
	mustPanic(t, "already voted", func() { poll.VoteWithWallet(cross(cur), id, 0) })
	if _, c := poll.Results(id); c[0] != 0 || c[1] != 1 {
		t.Fatalf("wallet poll counts %v", c)
	}
	setTime(fxNow + 7200)
	mustPanic(t, "closed", func() { poll.VoteWithWallet(cross(cur), id, 0) })
}

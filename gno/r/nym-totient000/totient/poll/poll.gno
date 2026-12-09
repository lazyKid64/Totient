// Package poll is Totient's demo: a poll where each Google identity votes
// once, with no wallet. A vote is signed by the voter's browser session key
// and checked by the login realm's Authorize.
package poll

import (
	"strconv"
	"strings"
	"time"

	"gno.land/p/nt/avl/v0"
	totient "gno.land/r/nym-totient000/totient/v1"
)

const (
	maxOptions     = 8
	maxQuestionLen = 200
	maxOptionLen   = 80
)

// Poll is one question and its tally.
type Poll struct {
	ID       int
	Question string
	Options  []string
	Counts   []int
	Closes   int64
	voters   avl.Tree // identity -> option index
}

var (
	admin address = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr"
	polls []*Poll
)

// CreatePoll opens a poll with options separated by "|". Admin only.
func CreatePoll(cur realm, question, options string, durationSec int64) int {
	if cur.Previous().Address() != admin {
		panic("poll: caller is not the admin")
	}
	question = strings.TrimSpace(question)
	if question == "" || len(question) > maxQuestionLen {
		panic("poll: question must be 1 to 200 bytes")
	}
	opts := strings.Split(options, "|")
	if len(opts) < 2 || len(opts) > maxOptions {
		panic("poll: need 2 to 8 options")
	}
	for i, o := range opts {
		o = strings.TrimSpace(o)
		if o == "" || len(o) > maxOptionLen {
			panic("poll: each option must be 1 to 80 bytes")
		}
		opts[i] = o
	}
	if durationSec < 60 || durationSec > 30*24*3600 {
		panic("poll: duration must be 1 minute to 30 days")
	}
	p := &Poll{
		ID:       len(polls) + 1,
		Question: question,
		Options:  opts,
		Counts:   make([]int, len(opts)),
		Closes:   time.Now().Unix() + durationSec,
	}
	polls = append(polls, p)
	return p.ID
}

// VoteAction is the action string a voter's session key signs.
func VoteAction(pollID, option int) string {
	return "vote:" + strconv.Itoa(pollID) + ":" + strconv.Itoa(option)
}

// Vote records one vote per Google identity. The session key must have
// signed VoteAction(pollID, option) with its next sequence number.
func Vote(cur realm, pollID, option int, sessionPubHex string, seq int64, sigHex string) string {
	p := get(pollID)
	if time.Now().Unix() >= p.Closes {
		panic("poll: poll is closed")
	}
	if option < 0 || option >= len(p.Options) {
		panic("poll: no such option")
	}
	id := totient.Authorize(cross(cur), sessionPubHex, VoteAction(pollID, option), seq, sigHex)
	if p.voters.Has(id) {
		panic("poll: this Google account already voted")
	}
	p.voters.Set(id, option)
	p.Counts[option]++
	return id
}

// HasVoted reports whether identity voted in poll pollID.
func HasVoted(pollID int, identity string) bool {
	return get(pollID).voters.Has(identity)
}

// Results returns the options and their counts.
func Results(pollID int) ([]string, []int) {
	p := get(pollID)
	return append([]string{}, p.Options...), append([]int{}, p.Counts...)
}

func get(id int) *Poll {
	if id < 1 || id > len(polls) {
		panic("poll: no such poll")
	}
	return polls[id-1]
}

// Render lists every poll with its tally.
func Render(path string) string {
	out := "# Totient demo poll\n\nOne vote per Google account, no wallet needed. Votes are verified on chain.\n\n"
	if len(polls) == 0 {
		return out + "No polls yet.\n"
	}
	now := time.Now().Unix()
	for i := len(polls) - 1; i >= 0; i-- {
		p := polls[i]
		state := "open"
		if now >= p.Closes {
			state = "closed"
		}
		out += "## " + strconv.Itoa(p.ID) + ". " + p.Question + " (" + state + ")\n\n| Option | Votes |\n| --- | --- |\n"
		for j, o := range p.Options {
			out += "| " + o + " | " + strconv.Itoa(p.Counts[j]) + " |\n"
		}
		out += "\n"
	}
	return out
}

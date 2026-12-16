// Package totient is Totient's front page on gnoweb. It stores nothing: every
// number on the page is read live from the Totient realms when it renders.
package totient

import (
	"strconv"
	"strings"

	"gno.land/r/nym-totient000/totient/account/v2"
	keys "gno.land/r/nym-totient000/totient/keys/v2"
	"gno.land/r/nym-totient000/totient/guestbook/v2"
	"gno.land/r/nym-totient000/totient/lab"
	"gno.land/r/nym-totient000/totient/poll/v2"
	login "gno.land/r/nym-totient000/totient/v2"
)

const (
	app  = "https://totient-phi.vercel.app"
	repo = "https://github.com/lazyKid64/Totient"
	ns   = "/r/nym-totient000/totient"
)

// Render shows what Totient is and its live numbers on this chain.
func Render(_ string) string {
	var b strings.Builder
	w := func(s ...string) {
		for _, x := range s {
			b.WriteString(x)
		}
	}

	w("# Totient\n\n",
		"**Sign in with Google. Use any Gno.land app. No wallet, no seed phrase.** ",
		"Totient checks Google's RS256 signature directly inside a Gno realm, with no separate proving service, ",
		"so any other realm can trust which Google account is acting with one call.\n\n",
		`<gno-button href="`, app, `/app" label="Sign in with Google" />`, "\n\n")

	w("<gno-columns>\n",
		"### Google sign-in, checked on chain\n",
		"Google's 2048-bit RSA signature is verified in GnoVM with `crypto/modexp`, for about 5.11M gas. **",
		itoa(stat(login.Render(""), "Logins")), "** sign-ins and **", itoa(stat(login.Render(""), "Identities")),
		"** Google identities so far.\n\n",
		`<gno-button href="`, ns, `/v2" label="Open the login realm" variant="outline" />`, "\n",
		"<gno-columns-sep />\n",
		"### One Google account, one vote\n",
		"Polls count one vote per Google account, and a linked wallet can vote too. **",
		itoa(votes()), "** votes across **", itoa(poll.Count()), "** polls.\n\n",
		`<gno-button href="`, app, `/poll" label="Vote in the live poll" variant="outline" />`, "\n",
		"<gno-columns-sep />\n",
		"### Gift links\n",
		"Turn GNOT into a link or QR code. Whoever opens it signs in with Google to claim it. **",
		itoa(account.AccountCount()), "** accounts, **", itoa(account.OpenClaims()), "** open gifts.\n\n",
		`<gno-button href="`, app, `/account" label="Open your account" variant="outline" />`, "\n",
		"</gno-columns>\n\n")

	w("<gno-columns>\n",
		"### Try to break it\n",
		"The Attack Lab runs **", itoa(lab.Count()), "** crafted tokens against the real verifier on chain: forged padding, `alg: none`, injected keys and more. None get in.\n\n",
		`<gno-button href="`, ns, `/lab" label="Open the Attack Lab" variant="outline" />`, "\n",
		"<gno-columns-sep />\n",
		"### Check it yourself\n",
		"Paste any sign-in transaction and your own browser re-verifies Google's signature. It trusts neither our server nor our relayer.\n\n",
		`<gno-button href="`, app, `/check" label="Check a login" variant="outline" />`, "\n",
		"<gno-columns-sep />\n",
		"### Add it to your realm\n",
		"Import Totient and call `Authorize`. The guestbook is a small working example, with **",
		itoa(guestbook.Count()), "** entries.\n\n",
		`<gno-button href="`, app, `/build" label="Get starter code" variant="outline" />`, "\n",
		"</gno-columns>\n\n")

	w("## How a Google sign-in reaches a realm\n\n",
		"1. **Your browser makes a session key** that can't be copied out, then sends you to Google, asking only for the basic `openid` login.\n",
		"2. **The login realm checks Google's token:** the RSA signature against Google's keys on chain, every claim, and a nonce bound to this chain, this realm and your session key. Each token works once.\n",
		"3. **Any realm calls `totient.Authorize`.** It checks your session key's signature, which names the calling realm, so it can't be replayed anywhere else.\n",
		"4. **A relayer pays the gas** but can't change what you signed. It can refuse to send, never forge.\n\n")

	w("## What you are trusting\n\n",
		"Google's signature, the code of these realms (public, and fixed once deployed), and Google's public keys, which go on chain only with **",
		itoa(keys.Threshold()), " of ", itoa(len(keys.Attesters())),
		"** attester approvals after a 3-hour public delay, with veto and pause. Key registry paused: **", yesNo(keys.Paused()), "**.\n\n",
		"> [!NOTE] Pseudonymous, not anonymous\n",
		"> No email, name or photo goes on chain, but Google's account number (`sub`) is visible in each sign-in transaction.\n\n",
		"> [!WARNING] Hackathon software\n",
		"> Unaudited. Account and gift links are capped at 5 GNOT per identity and 25 GNOT in total.\n\n")

	w("## Everything, live on Gno.land mainnet\n\n",
		"| What | Where |\n|---|---|\n",
		"| RS256 verifier | [`/p/nym-totient000/rs256`](/p/nym-totient000/rs256) |\n",
		"| Strict token parser | [`/p/nym-totient000/jwt`](/p/nym-totient000/jwt) |\n",
		"| Login realm | [`", ns, "/v2`](", ns, "/v2) |\n",
		"| 2-of-3 key registry | [`", ns, "/keys/v2`](", ns, "/keys/v2) |\n",
		"| Account and gift links | [`", ns, "/account/v2`](", ns, "/account/v2) |\n",
		"| Poll | [`", ns, "/poll/v2`](", ns, "/poll/v2) |\n",
		"| Guestbook | [`", ns, "/guestbook/v2`](", ns, "/guestbook/v2) |\n",
		"| Attack Lab | [`", ns, "/lab`](", ns, "/lab) |\n",
		"| Web app | [totient-phi.vercel.app](", app, ") |\n",
		"| Source code | [github.com/lazyKid64/Totient](", repo, ") |\n")
	return b.String()
}

// stat reads one number from the login realm's stats table.
func stat(page, name string) int {
	key := "| " + name + " | "
	i := strings.Index(page, key)
	if i < 0 {
		return 0
	}
	rest := page[i+len(key):]
	if j := strings.Index(rest, " "); j >= 0 {
		rest = rest[:j]
	}
	n, err := strconv.Atoi(rest)
	if err != nil {
		return 0
	}
	return n
}

func votes() int {
	total := 0
	for id := 1; id <= poll.Count(); id++ {
		_, counts := poll.Results(id)
		for _, c := range counts {
			total += c
		}
	}
	return total
}

func itoa(n int) string { return strconv.Itoa(n) }

func yesNo(v bool) string {
	if v {
		return "yes"
	}
	return "no"
}

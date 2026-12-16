package account_test

import (
	"chain"
	"chain/banker"
	"strings"
	"testing"

	account "gno.land/r/nym-totient000/totient/account/v2"
	keys "gno.land/r/nym-totient000/totient/keys/v2"
	totient "gno.land/r/nym-totient000/totient/v2"
)

// createClaim sends coins to the realm as the wallet `from`, then creates the link.
func createClaim(cur realm, from address, linkPub string, ttl int64, coins chain.Coins) int64 {
	pkgAddr := chain.PackageAddress("gno.land/r/nym-totient000/totient/account/v2")
	testing.SetRealm(testing.NewUserRealm(from))
	testing.SetOriginSend(coins)
	banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(from, pkgAddr, coins)
	return account.CreateClaim(cross(cur), linkPub, ttl)
}

// nextSeq is the session's next sequence number, so tests pick the
// pre-signed signature for it (a refused call may have used one up).
func nextSeq(t *testing.T, pub string) int64 {
	_, _, seq, ok := totient.SessionOf(pub)
	if !ok || seq >= 32 {
		t.Fatalf("session %s: ok=%v seq=%d", pub[:8], ok, seq)
	}
	return seq
}

// backEscrow gives the realm's bank account the coins its books say it
// holds: realm variables carry over between test functions, bank balances
// do not.
func backEscrow() {
	pkgAddr := chain.PackageAddress("gno.land/r/nym-totient000/totient/account/v2")
	testing.IssueCoins(pkgAddr, chain.Coins{{Denom: "ugnot", Amount: account.TotalEscrowed()}})
}

func ugnotOf(a address) int64 {
	return banker.NewReadonlyBanker().GetCoin(a, "ugnot")
}

// Runs after TestTotientAccount and TestZAdversary on the same state:
// Alice holds 0, Bob holds the full 5 GNOT, sessions A and B are open.
func TestZZClaimLinks(cur realm, t *testing.T) {
	setTime(fxNow)
	backEscrow()
	testing.IssueCoins(stranger, chain.Coins{{Denom: "ugnot", Amount: 10_000_000}})
	escrow0 := account.TotalEscrowed()
	ugnot := func(n int64) chain.Coins { return chain.Coins{{Denom: "ugnot", Amount: n}} }

	// 1. Creating a link needs a wallet calling directly, a clean key, a sane
	// lifetime and 0.05 to 5 GNOT.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	testing.SetOriginSend(ugnot(1_000_000))
	mustPanic(t, "direct wallet call", func() { account.CreateClaim(cross(cur), fxL1, 86400) })
	testing.SetRealm(testing.NewUserRealm(stranger))
	testing.SetOriginSend(ugnot(1_000_000))
	mustPanic(t, "32 bytes of lowercase hex", func() { account.CreateClaim(cross(cur), strings.ToUpper(fxL1), 86400) })
	mustPanic(t, "1 hour to 30 days", func() { account.CreateClaim(cross(cur), fxL1, 60) })
	mustPanic(t, "1 hour to 30 days", func() { account.CreateClaim(cross(cur), fxL1, 31*86400) })
	testing.SetOriginSend(ugnot(6_000_000))
	mustPanic(t, "50000 to 5000000", func() { account.CreateClaim(cross(cur), fxL1, 86400) })
	testing.SetOriginSend(ugnot(1_000_000))
	mustPanic(t, "bank balance mismatch", func() { account.CreateClaim(cross(cur), fxL1, 86400) })

	// 2. Four gifts: L1 for Alice, L2 to cancel, L3 to expire, L4 for Bob (full).
	if exp := createClaim(cur, stranger, fxL1, 86400, ugnot(1_000_000)); exp != fxNow+86400 {
		t.Fatalf("expires %d", exp)
	}
	createClaim(cur, stranger, fxL2, 86400, ugnot(500_000))
	createClaim(cur, stranger, fxL3, 3600, ugnot(300_000))
	createClaim(cur, stranger, fxL4, 86400, ugnot(200_000))
	if account.TotalEscrowed() != escrow0+2_000_000 || account.OpenClaims() != 4 {
		t.Fatalf("escrow %d open %d", account.TotalEscrowed(), account.OpenClaims())
	}
	if info := account.ClaimInfo(fxL1); !strings.Contains(info, `"status":"open","amount":1000000`) || !strings.Contains(info, string(stranger)) {
		t.Fatalf("info %s", info)
	}
	testing.SetOriginSend(ugnot(100_000))
	mustPanic(t, "already used", func() { account.CreateClaim(cross(cur), fxL1, 86400) })

	// 3. Claims that must fail. The relayer is a stranger; only signatures matter.
	testing.SetRealm(testing.NewUserRealm(stranger))
	// Bob's session cannot take Alice's gift: the link signed Alice's identity.
	q := nextSeq(t, fxPubB)
	mustPanic(t, "bad link signature", func() { account.ClaimGift(cross(cur), fxL1, fxL1SigAlice, fxPubB, q, fxClaimL1B[q]) })
	// A link signature for Bob does not work with Alice's session.
	q = nextSeq(t, fxPubA)
	mustPanic(t, "bad link signature", func() { account.ClaimGift(cross(cur), fxL1, fxL1SigBob, fxPubA, q, fxClaimL1A[q]) })
	// A session signature for another link is refused.
	q = nextSeq(t, fxPubA)
	mustPanic(t, "bad session signature", func() { account.ClaimGift(cross(cur), fxL1, fxL1SigAlice, fxPubA, q, fxClaimL2A[q]) })
	// Bob already holds 5 GNOT.
	q = nextSeq(t, fxPubB)
	mustPanic(t, "exceeds 5 GNOT cap", func() { account.ClaimGift(cross(cur), fxL4, fxL4SigBob, fxPubB, q, fxClaimL4B[q]) })
	if account.BalanceOf(fxAliceID) != 0 || account.OpenClaims() != 4 {
		t.Fatal("a refused claim moved coins")
	}

	// 4. Alice claims her gift with no wallet; it lands in her account once.
	q = nextSeq(t, fxPubA)
	if id := account.ClaimGift(cross(cur), fxL1, fxL1SigAlice, fxPubA, q, fxClaimL1A[q]); id != fxAliceID {
		t.Fatalf("claimed by %s", id)
	}
	if account.BalanceOf(fxAliceID) != 1_000_000 || account.ClaimInfo(fxL1) != `{"status":"used"}` {
		t.Fatalf("alice %d info %s", account.BalanceOf(fxAliceID), account.ClaimInfo(fxL1))
	}
	q = nextSeq(t, fxPubA)
	mustPanic(t, "no open gift", func() { account.ClaimGift(cross(cur), fxL1, fxL1SigAlice, fxPubA, q, fxClaimL1A[q]) })
	testing.SetRealm(testing.NewUserRealm(stranger))
	testing.SetOriginSend(ugnot(100_000))
	mustPanic(t, "already used", func() { account.CreateClaim(cross(cur), fxL1, 86400) })

	// 5. The emergency pause freezes create, claim and cancel.
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.Pause(cross(cur), "claim test")
	testing.SetRealm(testing.NewUserRealm(stranger))
	testing.SetOriginSend(ugnot(100_000))
	mustPanic(t, "registry is paused", func() { account.CreateClaim(cross(cur), fxL2, 86400) })
	mustPanic(t, "registry is paused", func() { account.CancelClaim(cross(cur), fxL2) })
	q = nextSeq(t, fxPubA)
	mustPanic(t, "registry is paused", func() { account.ClaimGift(cross(cur), fxL2, fxL2SigAlice, fxPubA, q, fxClaimL2A[q]) })
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.Unpause(cross(cur))
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.Unpause(cross(cur))

	// 6. Only the wallet that made a link can cancel it, and gets the coins back.
	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	mustPanic(t, "only the wallet that made", func() { account.CancelClaim(cross(cur), fxL2) })
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	mustPanic(t, "direct wallet call", func() { account.CancelClaim(cross(cur), fxL2) })
	testing.SetRealm(testing.NewUserRealm(stranger))
	before := ugnotOf(stranger)
	if n := account.CancelClaim(cross(cur), fxL2); n != 500_000 || ugnotOf(stranger)-before != 500_000 {
		t.Fatalf("cancel returned %d", n)
	}
	q = nextSeq(t, fxPubA)
	mustPanic(t, "no open gift", func() { account.ClaimGift(cross(cur), fxL2, fxL2SigAlice, fxPubA, q, fxClaimL2A[q]) })
	mustPanic(t, "no open gift", func() { account.CancelClaim(cross(cur), fxL2) })

	// 7. An expired link cannot be claimed, but its sender can still take it back.
	setTime(fxNow + 3600)
	if !strings.Contains(account.ClaimInfo(fxL3), `"status":"expired"`) {
		t.Fatalf("info %s", account.ClaimInfo(fxL3))
	}
	mustPanic(t, "has expired", func() { account.ClaimGift(cross(cur), fxL3, fxL3SigAlice, fxPubA, 0, fxClaimL3A[0]) })
	testing.SetRealm(testing.NewUserRealm(stranger))
	account.CancelClaim(cross(cur), fxL3)
	account.CancelClaim(cross(cur), fxL4)

	// 8. Books balance: escrow is balances plus open gifts, and the bank covers it.
	if account.OpenClaims() != 0 || account.TotalEscrowed() != escrow0+1_000_000 {
		t.Fatalf("open %d escrow %d (start %d)", account.OpenClaims(), account.TotalEscrowed(), escrow0)
	}
	if account.TotalEscrowed() != account.BalanceOf(fxAliceID)+account.BalanceOf(fxBobID) {
		t.Fatalf("escrow %d != balances", account.TotalEscrowed())
	}
	pkgAddr := chain.PackageAddress("gno.land/r/nym-totient000/totient/account/v2")
	if ugnotOf(pkgAddr) < account.TotalEscrowed() {
		t.Fatalf("bank %d < escrow %d", ugnotOf(pkgAddr), account.TotalEscrowed())
	}
	if s := account.Stats(); !strings.Contains(s, `"openClaims":0,"claimsMade":4,"claimsDone":1`) {
		t.Fatalf("stats %s", s)
	}
}

// Gifts funded from a Totient Account with no wallet, cancelled by session,
// listed by sender, and capped per sender. Bob (holding 5 GNOT) gifts with
// session B; session A has already spent its 2 GNOT.
func TestZZGiftFromAccount(cur realm, t *testing.T) {
	setTime(fxNow)
	backEscrow()
	escrow0 := account.TotalEscrowed()
	alice0 := account.BalanceOf(fxAliceID)
	bob0 := account.BalanceOf(fxBobID)
	testing.IssueCoins(stranger, chain.Coins{{Denom: "ugnot", Amount: 10_000_000}})
	testing.SetRealm(testing.NewUserRealm(stranger))

	// Nobody can gift more than they hold, or past their session's 2 GNOT.
	q := nextSeq(t, fxPubA)
	mustPanic(t, "insufficient balance", func() { account.GiftFromAccount(cross(cur), fxL7, 5_000_000, 86400, fxPubA, q, fxGiftL7A[q]) })
	q = nextSeq(t, fxPubB)
	mustPanic(t, "2 GNOT per-session", func() { account.GiftFromAccount(cross(cur), fxL7, 5_000_000, 86400, fxPubB, q, fxGiftL7B[q]) })
	// A relayer cannot change the amount or the lifetime the session signed.
	q = nextSeq(t, fxPubB)
	mustPanic(t, "bad session signature", func() { account.GiftFromAccount(cross(cur), fxL5, 400_000, 86400, fxPubB, q, fxGiftL5B[q]) })
	q = nextSeq(t, fxPubB)
	mustPanic(t, "bad session signature", func() { account.GiftFromAccount(cross(cur), fxL5, 300_000, 3600, fxPubB, q, fxGiftL5B[q]) })

	// Bob gifts 0.3 GNOT by link from his account, with no wallet.
	spent0 := account.SessionSpentOf(fxPubB)
	q = nextSeq(t, fxPubB)
	if id := account.GiftFromAccount(cross(cur), fxL5, 300_000, 86400, fxPubB, q, fxGiftL5B[q]); id != fxBobID {
		t.Fatalf("gift by %s", id)
	}
	if account.BalanceOf(fxBobID) != bob0-300_000 || account.TotalEscrowed() != escrow0 {
		t.Fatalf("bob %d escrow %d", account.BalanceOf(fxBobID), account.TotalEscrowed())
	}
	if account.SessionSpentOf(fxPubB) != spent0+300_000 {
		t.Fatalf("session spent %d", account.SessionSpentOf(fxPubB))
	}
	if got := account.ClaimsBy(fxBobID); got != `["`+fxL5+`"]` {
		t.Fatalf("claims by bob %s", got)
	}
	if info := account.ClaimInfo(fxL5); !strings.Contains(info, `"sender":"`+fxBobID+`"`) {
		t.Fatalf("info %s", info)
	}

	// Only Bob's own session can take it back; no wallet can.
	q = nextSeq(t, fxPubA)
	mustPanic(t, "only the account that made", func() { account.CancelGift(cross(cur), fxL5, fxPubA, q, fxUngiftL5A[q]) })
	mustPanic(t, "only the wallet that made", func() { account.CancelClaim(cross(cur), fxL5) })
	q = nextSeq(t, fxPubB)
	if n := account.CancelGift(cross(cur), fxL5, fxPubB, q, fxUngiftL5B[q]); n != 300_000 {
		t.Fatalf("cancel %d", n)
	}
	if account.BalanceOf(fxBobID) != bob0 || account.ClaimsBy(fxBobID) != "[]" || account.ClaimInfo(fxL5) != `{"status":"used"}` {
		t.Fatalf("after cancel: bob %d", account.BalanceOf(fxBobID))
	}

	// Bob's gift reaches Alice, who has never held a wallet.
	q = nextSeq(t, fxPubB)
	account.GiftFromAccount(cross(cur), fxL6, 200_000, 86400, fxPubB, q, fxGiftL6B[q])
	q = nextSeq(t, fxPubA)
	if id := account.ClaimGift(cross(cur), fxL6, fxL6SigAlice, fxPubA, q, fxClaimL6A[q]); id != fxAliceID {
		t.Fatalf("claimed by %s", id)
	}
	if account.BalanceOf(fxAliceID) != alice0+200_000 || account.BalanceOf(fxBobID) != bob0-200_000 || account.TotalEscrowed() != escrow0 {
		t.Fatalf("gift: alice %d bob %d escrow %d", account.BalanceOf(fxAliceID), account.BalanceOf(fxBobID), account.TotalEscrowed())
	}

	// At most 10 open links per sender; the sender can list and cancel them all.
	ugnot := chain.Coins{{Denom: "ugnot", Amount: 50_000}}
	for i := 0; i < account.MaxOpenClaims; i++ {
		createClaim(cur, stranger, strings.Repeat("0", 62)+"a"+string(rune('0'+i)), 86400, ugnot)
	}
	testing.SetOriginSend(ugnot)
	mustPanic(t, "at most 10 open", func() { account.CreateClaim(cross(cur), strings.Repeat("0", 62)+"bb", 86400) })
	list := account.ClaimsBy(string(stranger))
	if strings.Count(list, ",") != account.MaxOpenClaims-1 {
		t.Fatalf("list %s", list)
	}
	for i := 0; i < account.MaxOpenClaims; i++ {
		account.CancelClaim(cross(cur), strings.Repeat("0", 62)+"a"+string(rune('0'+i)))
	}
	if account.ClaimsBy(string(stranger)) != "[]" || account.TotalEscrowed() != escrow0 {
		t.Fatalf("after cleanup: %s escrow %d", account.ClaimsBy(string(stranger)), account.TotalEscrowed())
	}
}

func TestZZZRealmCap(cur realm, t *testing.T) {
	backEscrow()
	// Realm-wide cap: fill the realm to 25 GNOT with share-link deposits.
	// (Runs last: a full realm would block every test after it.)
	testing.IssueCoins(stranger, chain.Coins{{Denom: "ugnot", Amount: 30_000_000}})
	fill := []string{
		"1111111111111111111111111111111111111111111111111111111111111111",
		"2222222222222222222222222222222222222222222222222222222222222222",
		"3333333333333333333333333333333333333333333333333333333333333333",
		"4444444444444444444444444444444444444444444444444444444444444444",
		"5555555555555555555555555555555555555555555555555555555555555555",
	}
	for _, id := range fill {
		room := account.MaxTotalEscrow - account.TotalEscrowed()
		if room <= 0 {
			break
		}
		if room > account.MaxBalance {
			room = account.MaxBalance
		}
		if room < account.MinDeposit {
			break
		}
		depositCoins(cur, stranger, id, chain.Coins{{Denom: "ugnot", Amount: room}})
	}
	if account.TotalEscrowed() != account.MaxTotalEscrow {
		t.Fatalf("realm not full: %d", account.TotalEscrowed())
	}
	testing.SetRealm(testing.NewUserRealm(stranger))
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 50_000}})
	mustPanic(t, "realm-wide 25 GNOT", func() { account.Deposit(cross(cur), fxAliceID) })

	// A claim link counts toward the same cap.
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 100_000}})
	mustPanic(t, "realm-wide 25 GNOT", func() { account.CreateClaim(cross(cur), "ab"+fxL4[2:], 86400) })
}

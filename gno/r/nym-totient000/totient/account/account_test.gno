package account_test

import (
	"chain"
	"chain/banker"
	"strings"
	"testing"
	"time"

	account "gno.land/r/nym-totient000/totient/account"
	keys "gno.land/r/nym-totient000/totient/keys/v2"
	totient "gno.land/r/nym-totient000/totient/v2"
)

const (
	attA     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5zt3w6mdyjr"
	attB     address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5yt3w86z2py"
	stranger address = "g1w3hhg6t9de6z6ct5w3jhxar9wgk5xt3wvz8hh7"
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

func depositCoins(cur realm, from address, id string, coins chain.Coins) int64 {
	pkgAddr := chain.PackageAddress("gno.land/r/nym-totient000/totient/account")
	testing.SetRealm(testing.NewUserRealm(from))
	testing.SetOriginSend(coins)
	banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(from, pkgAddr, coins)
	return account.Deposit(cross(cur), id)
}

func TestTotientAccount(cur realm, t *testing.T) {
	setTime(fxNow - 2*keys.Delay)
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.ProposeKey(cross(cur), "k1", fxModulus)
	setTime(fxNow)

	// Log in Alice (session A) and Bob (session B).
	testing.SetRealm(testing.NewUserRealm(stranger))
	totient.Login(cross(cur), fxTokAliceA, fxPubA, fxSessExp)
	totient.Login(cross(cur), fxTokBobB, fxPubB, fxSessExp)

	// Fund stranger so they can deposit via share link to Alice.
	testing.IssueCoins(stranger, chain.Coins{
		{Denom: "foo", Amount: 100_000},
		{Denom: "ugnot", Amount: 20_000_000},
	})
	testing.IssueCoins(address(fxWalletX), chain.Coins{{Denom: "ugnot", Amount: 2_000_000}})

	// 1. Phantom OriginSend from a code realm is refused.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 500_000}})
	mustPanic(t, "direct wallet call", func() { account.Deposit(cross(cur), fxAliceID) })

	// 2. Bad identity, dust deposit, multi-denom coins, and phantom deposit mismatch are refused.
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "64 lowercase hex", func() { account.Deposit(cross(cur), "bad") })
	mustPanic(t, "at least 50000", func() {
		depositCoins(cur, stranger, fxAliceID, chain.Coins{{Denom: "ugnot", Amount: 1_000}})
	})
	testing.SetOriginSend(chain.Coins{{Denom: "foo", Amount: 100_000}})
	mustPanic(t, "only ugnot", func() { account.Deposit(cross(cur), fxAliceID) })

	// Simulated OriginSend without actually moving coins to the realm fails the bank invariant.
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 1_000_000}})
	mustPanic(t, "bank balance mismatch", func() { account.Deposit(cross(cur), fxAliceID) })

	// 3. Anyone can deposit GNOT to Alice's identity up to 5 GNOT.
	if bal := depositCoins(cur, stranger, fxAliceID, chain.Coins{{Denom: "ugnot", Amount: 3_000_000}}); bal != 3_000_000 {
		t.Fatalf("alice bal %d", bal)
	}
	if bal := depositCoins(cur, stranger, fxAliceID, chain.Coins{{Denom: "ugnot", Amount: 2_000_000}}); bal != 5_000_000 {
		t.Fatalf("alice bal %d", bal)
	}
	// Over-5-GNOT deposit panics cleanly.
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 100_000}})
	mustPanic(t, "exceeds 5 GNOT cap", func() { account.Deposit(cross(cur), fxAliceID) })

	// 4. Send validation & security checks: tampered amount, wrong caller, invalid address, self-send to realm.
	pkgAddr := chain.PackageAddress("gno.land/r/nym-totient000/totient/account")
	mustPanic(t, "invalid recipient", func() { account.Send(cross(cur), pkgAddr, 100_000, fxPubA, 0, fxSendA0Y) })
	mustPanic(t, "invalid recipient", func() { account.Send(cross(cur), address(""), 100_000, fxPubA, 0, fxSendA0Y) })
	mustPanic(t, "at least 1000", func() { account.Send(cross(cur), address(fxWalletY), 500, fxPubA, 0, fxSendA0Y) })
	// Signature made for direct Authorize call cannot be spent in account realm.
	mustPanic(t, "bad session signature", func() { account.Send(cross(cur), address(fxWalletY), 1_500_000, fxPubA, 0, fxSendA0YDirect) })
	// Relayer altering amount fails signature check.
	mustPanic(t, "bad session signature", func() { account.Send(cross(cur), address(fxWalletY), 1_600_000, fxPubA, 0, fxSendA0Y) })

	// Valid session Send moves real ugnot from realm escrow to WalletY.
	ro := banker.NewReadonlyBanker()
	beforeY := ro.GetCoin(address(fxWalletY), "ugnot")
	if id := account.Send(cross(cur), address(fxWalletY), 1_500_000, fxPubA, 0, fxSendA0Y); id != fxAliceID {
		t.Fatalf("send id %s", id)
	}
	if ro.GetCoin(address(fxWalletY), "ugnot")-beforeY != 1_500_000 {
		t.Fatal("walletY did not receive ugnot")
	}
	if account.BalanceOf(fxAliceID) != 3_500_000 {
		t.Fatalf("alice after send: %d", account.BalanceOf(fxAliceID))
	}
	// Replay of seq 0 fails.
	mustPanic(t, "wrong sequence number", func() { account.Send(cross(cur), address(fxWalletY), 1_500_000, fxPubA, 0, fxSendA0Y) })

	// 5. Internal Transfer between Google identities (no wallet needed) & 2 GNOT per-session cap.
	if id := account.Transfer(cross(cur), fxBobID, 400_000, fxPubA, 1, fxPayA1Bob); id != fxAliceID {
		t.Fatalf("transfer id %s", id)
	}
	if account.BalanceOf(fxBobID) != 400_000 || account.BalanceOf(fxAliceID) != 3_100_000 {
		t.Fatalf("balances alice=%d bob=%d", account.BalanceOf(fxAliceID), account.BalanceOf(fxBobID))
	}
	// Session A spent 1.9 GNOT so far; trying +0.2 GNOT exceeds 2 GNOT session cap.
	mustPanic(t, "2 GNOT per-session spend cap", func() { account.Transfer(cross(cur), fxBobID, 200_000, fxPubA, 2, fxPayA2OverCap) })
	// Exact +0.1 GNOT hits 2.0 GNOT cap and succeeds (seq 3 in revive test context).
	account.Transfer(cross(cur), fxBobID, 100_000, fxPubA, 3, fxPayA3ExactCap)
	if account.SessionSpentOf(fxPubA) != account.MaxSessionSpend {
		t.Fatalf("session spent %d", account.SessionSpentOf(fxPubA))
	}
	// Self-transfer refused.
	mustPanic(t, "cannot transfer to self", func() { account.Transfer(cross(cur), fxAliceID, 50_000, fxPubA, 4, fxPayA4Self) })

	// Bob tries sending 5 GNOT with only 0.5 GNOT balance (burns Bob seq 0 in revive).
	mustPanic(t, "insufficient balance", func() { account.Send(cross(cur), address(fxWalletY), 5_000_000, fxPubB, 0, fxSendB0TooMuch) })

	// 6. Recipient cap check on Transfer: top Alice up to 5 GNOT, then Bob cannot Transfer 50k to Alice.
	depositCoins(cur, stranger, fxBobID, chain.Coins{{Denom: "ugnot", Amount: 4_500_000}})
	depositCoins(cur, stranger, fxAliceID, chain.Coins{{Denom: "ugnot", Amount: 2_000_000}})
	mustPanic(t, "exceeds 5 GNOT cap", func() { account.Transfer(cross(cur), fxAliceID, 50_000, fxPubB, 1, fxPayB1Alice50k) })
	if account.TotalEscrowed() != account.BalanceOf(fxAliceID)+account.BalanceOf(fxBobID) {
		t.Fatalf("escrow mismatch total=%d sum=%d", account.TotalEscrowed(), account.BalanceOf(fxAliceID)+account.BalanceOf(fxBobID))
	}

	// 7. Emergency registry pause blocks Deposit, Send, and Transfer, while linked
	// wallet holders can always exit via WithdrawWithWallet.
	testing.SetRealm(testing.NewUserRealm(stranger))
	mustPanic(t, "not linked", func() { account.WithdrawWithWallet(cross(cur), stranger, 100_000) })

	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	totient.LinkWallet(cross(cur), fxLinkAliceX, fxPubC, fxSessExp)
	// Cannot withdraw through an intermediate code realm.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	mustPanic(t, "direct wallet call", func() { account.WithdrawWithWallet(cross(cur), stranger, 100_000) })

	// Trigger emergency pause in keys/v2.
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.Pause(cross(cur), "audit emergency test")
	testing.SetRealm(testing.NewUserRealm(stranger))
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 100_000}})
	mustPanic(t, "registry is paused", func() { account.Deposit(cross(cur), fxBobID) })
	mustPanic(t, "registry is paused", func() { account.Send(cross(cur), address(fxWalletY), 50_000, fxPubB, 2, fxSendB0TooMuch) })
	mustPanic(t, "registry is paused", func() { account.Transfer(cross(cur), fxAliceID, 50_000, fxPubB, 2, fxPayB1Alice50k) })

	// The pause freezes wallet exits too: a forged key could have linked a wallet.
	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	mustPanic(t, "registry is paused", func() { account.WithdrawWithWallet(cross(cur), address(fxWalletX), 100_000) })
	if !strings.Contains(account.Render(""), "Paused") {
		t.Fatal("render does not show the pause")
	}

	// Threshold attesters unpause; the linked wallet then drains Alice's full 5.0 GNOT.
	testing.SetRealm(testing.NewUserRealm(attA))
	keys.Unpause(cross(cur))
	testing.SetRealm(testing.NewUserRealm(attB))
	keys.Unpause(cross(cur))
	if keys.Paused() {
		t.Fatal("still paused")
	}
	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	beforeX := ro.GetCoin(address(fxWalletX), "ugnot")
	account.WithdrawWithWallet(cross(cur), address(fxWalletX), 5_000_000)
	if ro.GetCoin(address(fxWalletX), "ugnot")-beforeX != 5_000_000 {
		t.Fatal("walletX did not receive withdrawn ugnot")
	}
	if account.BalanceOf(fxAliceID) != 0 || account.AccountCount() != 1 {
		t.Fatalf("expected Alice empty & removed, bal=%d count=%d", account.BalanceOf(fxAliceID), account.AccountCount())
	}
	// In test revive(), the failed dust Deposit above left 1,000 ugnot sent prior to panic;
	// verify real bank balance >= TotalEscrowed and differs by exactly that 1,000 ugnot.
	if ro.GetCoin(pkgAddr, "ugnot") != account.TotalEscrowed()+1_000 {
		t.Fatalf("bank solvency mismatch bank=%d escrowed=%d", ro.GetCoin(pkgAddr, "ugnot"), account.TotalEscrowed())
	}

	// 8. Realm-wide cap: fill the realm to 25 GNOT with share-link deposits.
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

	// Render & Stats check.
	if !strings.Contains(account.Render(fxBobID), "5 GNOT") || !strings.Contains(account.Render(""), "attester keys") {
		t.Fatalf("render missing cap disclosure:\n%s", account.Render(fxBobID))
	}
	if !strings.Contains(account.Stats(), `"maxBalance":5000000`) || !strings.Contains(account.Stats(), `"maxTotalEscrow":25000000`) {
		t.Fatalf("unexpected stats: %s", account.Stats())
	}
}

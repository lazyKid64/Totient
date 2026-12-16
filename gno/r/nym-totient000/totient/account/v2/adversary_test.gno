package account_test

import (
	"chain"
	"testing"

	account "gno.land/r/nym-totient000/totient/account/v2"
	totient "gno.land/r/nym-totient000/totient/v2"
)

const maxI64 int64 = 9223372036854775807

func TestZAdversary(cur realm, t *testing.T) {
	// Runs after TestTotientAccount on the same state: Bob still holds funds,
	// Alice is empty, wallet X is linked to Alice.
	total := account.TotalEscrowed()
	bob := account.BalanceOf(fxBobID)

	// Alice's wallet cannot reach Bob's coins, any amount, overflow included.
	testing.SetRealm(testing.NewUserRealm(address(fxWalletX)))
	for _, n := range []int64{1_000, 5_000_000, maxI64} {
		mustPanic(t, "insufficient balance", func() { account.WithdrawWithWallet(cross(cur), address(fxWalletX), n) })
	}
	for _, n := range []int64{0, -1, -5_000_000, -maxI64 - 1, 999} {
		mustPanic(t, "at least 1000", func() { account.WithdrawWithWallet(cross(cur), address(fxWalletX), n) })
		mustPanic(t, "at least 1000", func() { account.Transfer(cross(cur), fxAliceID, n, fxPubB, 2, fxPayB1Alice50k) })
	}
	// Uppercase variants of the session key would dodge the spend cap: refused.
	upper := "F234073C0C1066480BFFDB4E03EF3256827D76E6E715263AFC6F175DD863F92A"
	mustPanic(t, "lowercase hex", func() { account.Transfer(cross(cur), fxAliceID, 50_000, upper, 2, fxPayB1Alice50k) })
	// Uppercase identity would split one person's balance in two: refused.
	mustPanic(t, "64 lowercase hex", func() {
		account.Deposit(cross(cur), "B44A6951C6ED24E17B682AEE7B33D997025BD44168957134202CCE4593884FBB")
	})
	// An unlinked wallet loses access at once.
	totient.Unlink(cross(cur))
	mustPanic(t, "not linked", func() { account.WithdrawWithWallet(cross(cur), address(fxWalletX), 1_000) })
	// Coins of another denomination next to ugnot are refused.
	testing.SetOriginSend(chain.Coins{{Denom: "foo", Amount: 1}, {Denom: "ugnot", Amount: 100_000}})
	mustPanic(t, "only ugnot", func() { account.Deposit(cross(cur), fxAliceID) })
	// Sessions die on time.
	setTime(fxSessExp)
	mustPanic(t, "session expired", func() { account.Transfer(cross(cur), fxAliceID, 50_000, fxPubB, 2, fxPayB1Alice50k) })
	if account.TotalEscrowed() != total || account.BalanceOf(fxBobID) != bob {
		t.Fatal("a refused call changed a balance")
	}
}

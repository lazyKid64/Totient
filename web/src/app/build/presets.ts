// Realm templates for the /build page.

export type Preset = { id: string; name: string; what: string; action: (p: string) => string; code: (login: string, p: string) => string };

export const PRESETS: Preset[] = [
  {
    id: "poll",
    name: "One-person poll",
    what: "One vote per Google account, no wallet needed.",
    action: (p) => `${p}vote:1:0`,
    code: (login, p) => `import (
	"strconv"

	totient "${login}"
	"gno.land/p/nt/avl/v0"
)

var voters avl.Tree // identity -> option

func Vote(cur realm, poll, option int, pub string, seq int64, sig string) {
	action := "${p}vote:" + strconv.Itoa(poll) + ":" + strconv.Itoa(option)
	id := totient.Authorize(cross(cur), pub, action, seq, sig)
	if voters.Has(id) {
		panic("already voted")
	}
	voters.Set(id, option)
}`,
  },
  {
    id: "claim",
    name: "One claim per person",
    what: "An airdrop, a ticket or a badge that each Google account can take once.",
    action: (p) => `${p}claim`,
    code: (login, p) => `import (
	totient "${login}"
	"gno.land/p/nt/avl/v0"
)

var claimed avl.Tree // identity -> true

func Claim(cur realm, pub string, seq int64, sig string) string {
	id := totient.Authorize(cross(cur), pub, "${p}claim", seq, sig)
	if claimed.Has(id) {
		panic("already claimed")
	}
	claimed.Set(id, true)
	return id
}`,
  },
  {
    id: "gate",
    name: "Linked-wallet gate",
    what: "Let only wallets linked to a Google account call a function. The wallet pays its own gas.",
    action: () => "",
    code: (login) => `import totient "${login}"

func MembersOnly(cur realm) string {
	id, ok := totient.IdentityOf(cur.Previous().Address())
	if !ok {
		panic("link this wallet to a Google account first")
	}
	return id
}`,
  },
  {
    id: "board",
    name: "Signed message board",
    what: "Every post is signed by a Google account. Put the whole message in the action so nobody can change it.",
    action: (p) => `${p}post:hello tavern`,
    code: (login, p) => `import (
	totient "${login}"
	"gno.land/p/nt/avl/v0"
)

var posts avl.Tree // identity -> message

func Post(cur realm, message, pub string, seq int64, sig string) {
	if len(message) == 0 || len(message) > 280 {
		panic("1 to 280 bytes")
	}
	id := totient.Authorize(cross(cur), pub, "${p}post:"+message, seq, sig)
	posts.Set(id, message)
}`,
  },
];

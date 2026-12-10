package keys

// The trust settings this registry starts with. scripts/deploy-keys-v2.sh
// rewrites this file from ADMIN and ATTESTERS before deploying, so the live
// registry starts at 2 of 3 fresh keys without waiting out GovDelay. The values
// below are test addresses for `gno test`.
var (
	admin     address = "g1klqw9tsk75psgmtxptw04wrdux9nlck8x3esgr"
	attesters         = []address{
		"g1w3hhg6t9de6z6ct5w3jhxar9wgk5zt3w6mdyjr",
		"g1w3hhg6t9de6z6ct5w3jhxar9wgk5yt3w86z2py",
		"g1w3hhg6t9de6z6ct5w3jhxar9wgk5xt3wvz8hh7",
	}
	threshold = 2
)

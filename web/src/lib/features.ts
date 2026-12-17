import { ACCOUNT_ENABLED, REALMS, realmUrl, ORG_ENABLED, REPO_ENABLED } from "./config";

// Every feature, in one short sentence each. Used by /features.
export type Feature = { title: string; what: string; label: string; href: string; external?: boolean; hard?: boolean };
export type FeatureGroup = { title: string; items: Feature[] };

const account: Feature[] = ACCOUNT_ENABLED
  ? [
      {
        title: "Totient Account",
        what: "Hold and send GNOT with your Google account. No wallet needed.",
        label: "Open your account",
        href: "/account",
      },
      {
        title: "Gift links",
        what: "Send GNOT as a link. Your friend signs in with Google to claim it, or you take it back.",
        label: "Make a gift link",
        href: "/account#gift-h",
      },
    ]
  : [];

const org: Feature[] = ORG_ENABLED
  ? [
      {
        title: "Company votes",
        what: "Private votes by invite link. Each person signs in with Google and votes once.",
        label: "Open a vote",
        href: "/org",
      },
    ]
  : [];

const repo: Feature[] = REPO_ENABLED
  ? [
      {
        title: "GitHub repo identity",
        what: "A GitHub workflow proves its repo and commit on chain, with no private key.",
        label: "See the releases",
        href: "/repo",
      },
    ]
  : [];

export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    title: "Sign in",
    items: [
      {
        title: "Google sign-in on chain",
        what: "A Gno realm checks Google's RS256 signature itself. No oracle.",
        label: "Sign in",
        href: "/app",
      },
      {
        title: "No wallet, no seed phrase",
        what: "Your browser makes a one-time key that lasts for one short session.",
        label: "See your session",
        href: "/app",
      },
      {
        title: "Single-use signatures",
        what: "Each signature works once, for one action, in one realm.",
        label: "Try to reuse one",
        href: "/app#break",
      },
      {
        title: "Optional wallet link",
        what: "Connect an Adena wallet to your Google identity with a fresh sign-in.",
        label: "Link a wallet",
        href: "/app?link=adena",
      },
      {
        title: "No email, name or photo",
        what: "Only Google's account number goes on chain. You are pseudonymous, not anonymous.",
        label: "Read the limits",
        href: "/gas",
      },
    ],
  },
  {
    title: "Use it",
    items: [
      ...account,
      ...org,
      ...repo,
      {
        title: "One account, one vote",
        what: "The poll counts one vote per Google account.",
        label: "Vote",
        href: "/poll",
      },
      {
        title: "Poll links and QR codes",
        what: "Share a poll with anyone. They come back to it after signing in.",
        label: "Share a poll",
        href: "/poll",
      },
      {
        title: "Gas paid for you",
        what: "A relayer pays the fee. It can't change or forge what you signed.",
        label: "See who pays",
        href: "/poll",
      },
    ],
  },
  {
    title: "Build on it",
    items: [
      {
        title: "Works in any realm",
        what: "The guestbook adds Google identity with a single import.",
        label: "Open the guestbook",
        href: "/guestbook",
      },
      {
        title: "Realm builder",
        what: "Pick a preset, name your realm and copy the Gno code.",
        label: "Build a realm",
        href: "/build",
      },
      {
        title: "Measured gas",
        what: "Checking a real Google signature costs about 5.1M gas.",
        label: "See the numbers",
        href: "/gas",
      },
    ],
  },
  {
    title: "Check it yourself",
    items: [
      {
        title: "Re-check any login",
        what: "Verify a sign-in again in your own browser.",
        label: "Check a login",
        href: "/check",
        hard: true,
      },
      {
        title: "Public proof",
        what: "Look up what the chain knows about an identity or wallet.",
        label: "Look one up",
        href: "/verify",
      },
      {
        title: "Attack Lab",
        what: "Run 15 forged tokens against the live realm and watch it refuse them.",
        label: "Run an attack",
        href: "/lab",
      },
      {
        title: "Key registry with a delay",
        what: "New Google keys need 2 of 3 attesters and a public wait before they work.",
        label: "See the keys",
        href: "/trust",
      },
      {
        title: "Google key watch",
        what: "Compares Google's live keys with the ones on chain.",
        label: "Compare keys",
        href: "/trust",
      },
      {
        title: "Open on chain",
        what: "Every realm shows its own state, so you don't have to trust this site.",
        label: "Read the realm",
        href: realmUrl(REALMS.login),
        external: true,
      },
    ],
  },
];

export const FEATURE_COUNT = FEATURE_GROUPS.reduce((n, g) => n + g.items.length, 0);

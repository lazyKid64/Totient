// Public configuration. Nothing here is secret: the OAuth client ID is public
// by design, and the relayer key is read only on the server (relayer.ts).

export const CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "1079768263101-6tbil6qsmt6rdd6ojrcof2hmqaod6k8d.apps.googleusercontent.com";

export const CHAIN_ID = process.env.NEXT_PUBLIC_CHAIN_ID ?? "onyx-1";
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://rpc.onyx.testnets.gno.land:443";
export const GNOWEB_URL = process.env.NEXT_PUBLIC_GNOWEB_URL ?? "https://onyx.testnets.gno.land";

/** Gno's public transaction indexer, for account history (server only).
 *  Empty on a chain that has none: the page then says history is unavailable. */
const INDEXERS: Record<string, string> = {
  "onyx-1": "https://indexer.onyx.testnets.gno.land/graphql/query",
  "gnoland-1": "https://indexer.gno.land/graphql/query",
};
export const INDEXER_URL = process.env.INDEXER_URL ?? INDEXERS[CHAIN_ID] ?? "";
/** No account/v2 event is older than this block. Searching from it, not from
 *  block 1, takes the query from seconds to under one. */
export const HISTORY_FROM: number = { "onyx-1": 1_896_900, "gnoland-1": 2_326_000 }[CHAIN_ID] ?? 0;

const NS = "gno.land/r/nym-totient000/totient";

/** Which generation of realms the app uses. v2 (2-of-3 key registry, wallet
 *  links bound to a fresh sign-in, logout, pruning, events) replaces v1 once
 *  its keys have passed their public delay; v1 stays live on chain. */
const DEFAULT_VERSION = "v2";
export const VERSION: "v1" | "v2" = (process.env.NEXT_PUBLIC_TOTIENT_VERSION ?? DEFAULT_VERSION) === "v2" ? "v2" : "v1";

export const ACCOUNT_REALM = process.env.NEXT_PUBLIC_ACCOUNT_REALM ?? "";
export const ACCOUNT_ENABLED = Boolean(ACCOUNT_REALM);

/** The GitHub repo identity realm. Unset until it is deployed on this chain. */
export const REPO_REALM = process.env.NEXT_PUBLIC_REPO_REALM ?? "";
export const REPO_ENABLED = Boolean(REPO_REALM);

/** The company votes realm. Unset until it is deployed on this chain. */
export const ORG_REALM = process.env.NEXT_PUBLIC_ORG_REALM ?? "";
export const ORG_ENABLED = Boolean(ORG_REALM);

const BY_VERSION = {
  v1: { login: `${NS}/v1`, keys: `${NS}/keys`, poll: `${NS}/poll`, guestbook: `${NS}/guestbook` },
  v2: { login: `${NS}/v2`, keys: `${NS}/keys/v2`, poll: `${NS}/poll/v2`, guestbook: `${NS}/guestbook/v2` },
} as const;

export const REALMS = {
  ...BY_VERSION[VERSION],
  // The Attack Lab is stateless demo code and stays on its first version.
  lab: `${NS}/lab`,
  account: ACCOUNT_REALM,
  repo: REPO_REALM,
  org: ORG_REALM,
} as const;

/** Marks the realm field of a v2 wallet-link nonce (totient/v2 LinkSuffix). */
export const LINK_SUFFIX = "#link:";

/** gnoweb page of a realm, e.g. realmUrl(REALMS.poll). */
export function realmUrl(path: string): string {
  return `${GNOWEB_URL}/${path.replace(/^gno\.land\//, "")}`;
}

/** Session lifetime requested at sign-in. The realm allows at most 3600 s. */
export const SESSION_SECONDS = 30 * 60;
/** Matches MaxSession in the login realm. */
export const MAX_SESSION_SECONDS = 3600;

export const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"] as const;
/** Server only. Overridable so the end-to-end test can serve its own keys. */
export const GOOGLE_JWKS_URL = process.env.GOOGLE_JWKS_URL ?? "https://www.googleapis.com/oauth2/v3/certs";

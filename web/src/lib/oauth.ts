// Google sign-in with the OpenID Connect implicit flow, scope "openid" only.
// With no email or profile scope, Google's ID token carries no email, name or
// photo: just Google's account number (sub). The token goes on chain, so no
// personal data does, but sub is public and the same for every app the user
// signs in to: identities are pseudonymous, not anonymous.
import { CLIENT_ID } from "./config";

export function googleAuthUrl(redirectUri: string, nonce: string, state: string): string {
  const q = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "id_token",
    scope: "openid",
    nonce,
    state,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export type Returned = { idToken: string; state: string } | { error: string } | null;

/** Reads Google's reply from the URL fragment. */
export function parseReturn(hash: string): Returned {
  if (!hash || hash.length < 2) return null;
  const q = new URLSearchParams(hash.slice(1));
  const error = q.get("error");
  if (error) return { error };
  const idToken = q.get("id_token");
  const state = q.get("state");
  if (!idToken || !state) return null;
  return { idToken, state };
}

/** Decodes a JWT's header and payload for display only (no verification). */
export function peek(token: string): { header: Record<string, unknown>; payload: Record<string, unknown> } | null {
  try {
    const [h, p] = token.split(".");
    const dec = (s: string) =>
      JSON.parse(
        atob(
          s
            .replace(/-/g, "+")
            .replace(/_/g, "/")
            .padEnd(Math.ceil(s.length / 4) * 4, "="),
        ),
      );
    return { header: dec(h), payload: dec(p) };
  } catch {
    return null;
  }
}

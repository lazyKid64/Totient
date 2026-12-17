// Remembers which page started a sign-in, so the person lands back there
// (for example on a shared poll link) once the login is on chain. Only a few
// same-site paths are accepted, so a crafted link cannot send anyone away.
const KEY = "totient.returnTo";
const ALLOWED = /^\/(poll|guestbook|verify|check|build|trust|gas|features|account|claim|org|repo)(?:[/?#][\w\-./?#=&%]*)?$/;

/** The path if it is a safe place to return to, else null. */
export function safeReturn(path: string | null | undefined): string | null {
  if (!path || path.length > 200 || path.includes("//") || path.includes("\\")) return null;
  return ALLOWED.test(path) ? path : null;
}

/** Stores path (if safe) for the sign-in that is about to start. */
export function rememberReturn(path: string | null | undefined): void {
  const safe = safeReturn(path);
  try {
    if (safe) sessionStorage.setItem(KEY, safe);
    else sessionStorage.removeItem(KEY);
  } catch {
    // storage blocked: the person simply stays on /app
  }
}

/** Reads and forgets the stored path. */
export function takeReturn(): string | null {
  try {
    const v = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return safeReturn(v);
  } catch {
    return null;
  }
}

/** The /app link that brings the person back to path after signing in. */
export function signInHref(path: string): string {
  const safe = safeReturn(path);
  return safe ? `/app?next=${encodeURIComponent(safe)}` : "/app";
}

/** Remembers where a sign-in started: the page itself, or on /app its ?next. */
export function rememberFromLocation(): void {
  const { pathname, search, hash } = window.location;
  rememberReturn(pathname === "/app" ? new URLSearchParams(search).get("next") : pathname + search + hash);
}

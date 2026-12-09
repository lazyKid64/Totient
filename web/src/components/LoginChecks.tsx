"use client";

import { CHAIN_ID, CLIENT_ID, REALMS } from "@/lib/config";
import { loginChecks } from "@/lib/inspect";

/** Every rule the login realm applied to this sign-in, with the value it
 *  checked. The login transaction went through, so each one passed on chain. */
export default function LoginChecks({ token, pub, exp, identity }: { token: string; pub: string; exp: number; identity: string }) {
  const checks = loginChecks({
    token,
    sessionPub: pub,
    sessionExpiry: exp,
    identity,
    chainId: CHAIN_ID,
    loginRealm: REALMS.login,
    clientId: CLIENT_ID,
  });
  return (
    <ul className="checks" aria-label="Rules the login realm checked">
      {checks.map((c) => (
        <li key={c.rule}>
          <span className={c.ok ? "ok" : "bad"} aria-label={c.ok ? "passed" : "mismatch"}>
            {c.ok ? "✓" : "✗"}
          </span>
          <span className="rule">rule {c.rule}</span>
          <span>
            {c.title}
            <span className="val">{c.value}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

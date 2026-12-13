"use client";

import { CHAIN_ID, REALMS } from "@/lib/config";
import { actionMessage, actionTag, toHex } from "@/lib/encoding";

/** Shows exactly what a session key signs for Authorize: each field of the
 *  message, the raw bytes, and the signature. */
export default function SignedBytes({ callerRealm, action, seq, sig }: { callerRealm: string; action: string; seq: number; sig?: string }) {
  const msg = actionMessage(CHAIN_ID, REALMS.login, callerRealm, action, seq);
  const fields: [string, string, string][] = [
    ["domain", actionTag(REALMS.login), "keeps this signature from meaning anything else"],
    ["chain", CHAIN_ID, "useless on any other chain"],
    ["login realm", REALMS.login, "only this login realm accepts it"],
    ["calling realm", callerRealm || "(none: a wallet calling directly)", "only this realm can spend it"],
    ["action", action, "what you agreed to; nobody can change it"],
    ["sequence", String(seq), "works once, then the session moves on"],
  ];
  return (
    <div className="signed">
      <table>
        <tbody>
          {fields.map(([k, v, why]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>
                <span className="mono">{v}</span>
                <span className="why">{why}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>Raw bytes signed ({msg.length} bytes, each field length-prefixed)</summary>
        <p className="mono hex">{toHex(msg)}</p>
        {sig && (
          <>
            <p className="muted" style={{ margin: "8px 0 4px" }}>
              ed25519 signature (64 bytes)
            </p>
            <p className="mono hex">{sig}</p>
          </>
        )}
      </details>
    </div>
  );
}

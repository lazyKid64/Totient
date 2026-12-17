/** Pulls the realm's own panic message ("totient: ...", "jwt: ...", ...) out
 *  of a node error log, so users see why the chain refused, not a stack. */
export function realmReason(log: string): string {
  const m = /\b((?:totient|jwt|rs256|keys|poll|guestbook|account|lab|repo|github|org): [^\n"]{1,200})/.exec(log);
  if (m) return m[1].trim();
  if (/out of gas/i.test(log)) return "out of gas";
  if (/insufficient/i.test(log)) return "relayer is out of funds";
  if (/unknown address|account .*(not found|does not exist)|no account/i.test(log))
    return "the relayer account does not exist on this chain (fund it first)";
  if (/unauthorized|signature verification failed|sequence/i.test(log))
    return "the relayer's transaction was not accepted (account sequence or key); try again";
  // Show the node's own words, so an unexpected refusal can still be diagnosed.
  const line = log
    .split("\n")
    .map((l) => l.replace(/--= \/?Error =--|^Data:\s*/g, "").trim())
    .find((l) => l.length > 3 && !/^Msg Traces/.test(l));
  return line ? `the chain refused the transaction: ${line.slice(0, 160)}` : "the chain refused the transaction";
}

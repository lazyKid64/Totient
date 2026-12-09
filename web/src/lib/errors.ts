/** Pulls the realm's own panic message ("totient: ...", "jwt: ...", ...) out
 *  of a node error log, so users see why the chain refused, not a stack. */
export function realmReason(log: string): string {
  const m = /\b((?:totient|jwt|rs256|keys|poll|lab): [^\n"]{1,200})/.exec(log);
  if (m) return m[1].trim();
  if (/out of gas/i.test(log)) return "out of gas";
  if (/insufficient/i.test(log)) return "relayer is out of funds";
  return "the chain refused the transaction";
}

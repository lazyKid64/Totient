// Keeper for Totient's key registry (keys/v2). It compares Google's live
// signing keys with the registry and reports anything that needs an
// attester, so logins never stop when Google rotates its keys:
//
//   - a Google key that is not registered, or still lacks approvals
//   - a registered key that expires within RENEW_DAYS (default 7)
//   - a registry key that Google no longer publishes (consider Revoke)
//   - the registry being paused, or a governance change being scheduled
//     (a new attester set or admin: check it is expected, or cancel it)
//
//   node scripts/keeper.mjs                 check only; exits 1 if action is needed
//   node scripts/keeper.mjs --propose KEY   also proposes/renews each key with
//                                           gnokey as attester KEY (asks for its
//                                           password per transaction)
//
// It holds no key itself. Run it from cron or Task Scheduler, or in CI in
// check mode (no secrets needed): a non-zero exit is the alert. One attester
// key alone can never activate a key, because the registry needs 2 of 3.
import { spawnSync } from "node:child_process";
import { GnoJSONRPCProvider } from "@gnolang/gno-js-client";

const RPC = process.env.RPC ?? "https://rpc.onyx.testnets.gno.land:443";
const CHAIN = process.env.CHAIN ?? "onyx-1";
const KEYS = process.env.KEYS_REALM ?? "gno.land/r/nym-totient000/totient/keys/v2";
const RENEW_DAYS = Number(process.env.RENEW_DAYS ?? 7);
const CERTS = "https://www.googleapis.com/oauth2/v3/certs";

const args = process.argv.slice(2);
const proposeAs = args[0] === "--propose" ? args[1] : null;
if (args[0] === "--propose" && !proposeAs) throw new Error("usage: --propose <gnokey key name>");

/** Google's RS256 keys as { kid: hexModulus }, refusing anything unexpected. */
async function googleKeys() {
  const r = await fetch(CERTS, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${CERTS}: HTTP ${r.status}`);
  const out = {};
  for (const k of (await r.json()).keys ?? []) {
    if (k.kty !== "RSA" || k.alg !== "RS256" || k.e !== "AQAB") throw new Error(`unexpected Google key ${k.kid}`);
    const n = Buffer.from(k.n, "base64url");
    if (n.length !== 256) throw new Error(`Google key ${k.kid} is not 2048-bit`);
    if (!/^[A-Za-z0-9._-]{1,128}$/.test(k.kid)) throw new Error(`unexpected kid ${k.kid}`);
    out[k.kid] = n.toString("hex");
  }
  return out;
}

/** Parses one qeval result line: ("..." string) or (true bool). */
function evalValue(out) {
  const m = /^\((.*) (\S+)\)$/.exec(out.trim().split("\n")[0]);
  if (!m) throw new Error(`unexpected qeval output: ${out.slice(0, 80)}`);
  return m[2] === "string" ? JSON.parse(m[1]) : m[1];
}

const provider = await GnoJSONRPCProvider.create(RPC);
const q = async (expr) => evalValue(await provider.evaluateExpression(KEYS, expr));

const google = await googleKeys();
const reg = JSON.parse(await q("JSON()"));
const now = reg.now;
const byKid = Object.fromEntries(reg.keys.map((k) => [k.kid, k]));
const actions = [];
const alerts = [];

if (reg.paused) alerts.push("the registry is PAUSED: no logins succeed until threshold attesters unpause");
const page = await provider.getRenderOutput(KEYS, "");
if (page.includes("**Scheduled:**")) alerts.push("a governance change is scheduled (see the registry page): confirm it, or cancel it");

for (const [kid, n] of Object.entries(google)) {
  const k = byKid[kid];
  const status = k ? k.status : await q(`Status("${kid}")`);
  if (!k) {
    actions.push({ kid, n, why: `not registered (${status})` });
  } else if (k.status === "active" && k.expires - now < RENEW_DAYS * 86400) {
    actions.push({ kid, n, why: `expires in ${Math.floor((k.expires - now) / 3600)} h: renew` });
  } else if (k.status.includes("expired")) {
    actions.push({ kid, n, why: "expired: renew" });
  } else {
    console.log(`ok      ${kid}: ${k.status}${k.status === "active" ? `, ${Math.floor((k.expires - now) / 86400)} days left` : ""}`);
  }
}
for (const k of reg.keys) {
  if (!(k.kid in google) && k.status === "active") alerts.push(`${k.kid} is active but Google no longer publishes it: consider Revoke`);
}

for (const a of actions) console.log(`ACTION  ${a.kid}: ${a.why}`);
for (const a of alerts) console.log(`ALERT   ${a}`);

if (proposeAs) {
  for (const a of actions) {
    console.log(`== ${proposeAs} proposes ${a.kid}`);
    const r = spawnSync(
      "gnokey",
      [
        "maketx",
        "call",
        "-pkgpath",
        KEYS,
        "-func",
        "ProposeKey",
        "-args",
        a.kid,
        "-args",
        a.n,
        "-gas-fee",
        "50000ugnot",
        "-gas-wanted",
        "40000000",
        "-broadcast",
        "-chainid",
        CHAIN,
        "-remote",
        RPC,
        proposeAs,
      ],
      { stdio: ["inherit", "pipe", "inherit"], encoding: "utf8" },
    );
    const ok = /OK!/.test(r.stdout ?? "");
    console.log(ok ? `   sent; now: ${await q(`Status("${a.kid}")`)}` : `   failed:\n${r.stdout}`);
  }
}

if (actions.length || alerts.length) process.exit(1);
console.log("All of Google's keys are registered and current.");

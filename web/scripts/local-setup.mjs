// Sets up a local dev chain for scripts/local-demo.sh: registers Google's
// current signing keys (read as "kid hex" lines on stdin) and opens a demo
// poll, signing as gnodev's public test1 key. Never point this at a real chain.
import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";

const RPC = process.env.LOCAL_RPC ?? "http://127.0.0.1:26657";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(RPC)) throw new Error("local-setup only runs against a local node");
// gnodev's well-known test1 key (public; holds test tokens on dev chains only).
const TEST1 =
  "source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast";
const KEYS = "gno.land/r/nym-totient000/totient/keys";
const POLL = "gno.land/r/nym-totient000/totient/poll";

const input = await new Promise((res) => {
  let s = "";
  process.stdin.on("data", (d) => (s += d)).on("end", () => res(s));
});
const keys = input
  .split("\n")
  .map((l) => l.trim().split(/\s+/))
  .filter((p) => p.length === 2);
if (keys.length === 0) throw new Error("no Google keys on stdin");

const provider = await GnoJSONRPCProvider.create(RPC);
const w = await GnoWallet.fromMnemonic(TEST1);
w.connect(provider);
const fee = { gas_wanted: 100_000_000n, gas_fee: "1000000ugnot" };

async function call(pkg, fn, args) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await w.callMethod(pkg, fn, args, TransactionEndpoint.BROADCAST_TX_COMMIT, undefined, undefined, fee);
      const err = r.check_tx?.ResponseBase?.Error ?? r.deliver_tx?.ResponseBase?.Error;
      if (err) throw new Error(r.deliver_tx?.ResponseBase?.Log || r.check_tx?.ResponseBase?.Log || "transaction failed");
      return r;
    } catch (e) {
      // gnodev's first transaction can fail on a stale account sequence.
      if (attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

for (const [kid, hex] of keys) {
  await call(KEYS, "ProposeKey", [kid, hex]);
  const st = await provider.evaluateExpression(KEYS, `Status("${kid}")`);
  console.log(`   key ${kid}: ${st.trim()}`);
}
const count = await provider.evaluateExpression(POLL, "Count()");
if (count.includes("(0 int)")) {
  await call(POLL, "CreatePoll", ["Which should Gno.land support next for sign-in?", "Apple|Microsoft|GitHub|Passkeys", "86400"]);
  console.log("   demo poll opened");
}

import { ed25519 } from "@noble/curves/ed25519.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { LOGIN, ACCOUNT } = vi.hoisted(() => ({
  LOGIN: "gno.land/r/nym-totient000/totient/v2",
  ACCOUNT: "gno.land/r/nym-totient000/totient/account",
}));
vi.mock("./config", async (orig) => {
  const real = await orig<typeof import("./config")>();
  return { ...real, ACCOUNT_ENABLED: true, REALMS: { ...real.REALMS, login: LOGIN, account: ACCOUNT } };
});
const chain = vi.hoisted(() => ({
  accountBalanceOf: vi.fn(),
  accountSessionSpent: vi.fn(),
  knownIdentity: vi.fn(),
  readAccountStats: vi.fn(),
  readSession: vi.fn(),
}));
vi.mock("./chain", () => chain);

import { precheckAccountTx } from "./account";
import { CHAIN_ID } from "./config";
import { actionMessage, toHex, transferAccountAction } from "./encoding";

const me = "aa".repeat(32);
const friend = "bb".repeat(32);
const sk = ed25519.utils.randomSecretKey();
const tx = (amount = 100_000, to = friend) => ({
  mode: "transfer" as const,
  to,
  amount,
  sessionPub: toHex(ed25519.getPublicKey(sk)),
  seq: 0,
  sig: toHex(ed25519.sign(actionMessage(CHAIN_ID, LOGIN, ACCOUNT, transferAccountAction(to, amount), 0), sk)),
});

describe("precheckAccountTx", () => {
  beforeEach(() => {
    chain.readSession.mockResolvedValue({ identity: me, expires: Date.now() / 1000 + 600, nextSeq: 0 });
    chain.readAccountStats.mockResolvedValue({ maxBalance: 5_000_000, maxSessionSpend: 2_000_000 });
    chain.accountSessionSpent.mockResolvedValue(0);
    chain.accountBalanceOf.mockImplementation(async (id: string) => (id === me ? 1_000_000 : 0));
    chain.knownIdentity.mockResolvedValue(true);
  });

  it("accepts a signed transfer to someone who has signed in", async () => {
    await expect(precheckAccountTx(tx())).resolves.toBe(me);
  });

  it("refuses when the recipient is unknown, and also when the check itself fails", async () => {
    chain.knownIdentity.mockResolvedValue(false);
    await expect(precheckAccountTx(tx())).rejects.toThrow(/ever signed in/);
    chain.knownIdentity.mockResolvedValue(null);
    await expect(precheckAccountTx(tx())).rejects.toThrow(/could not check/);
  });

  it("refuses a changed amount, an overdraft, the session cap and a full recipient", async () => {
    await expect(precheckAccountTx({ ...tx(), amount: 900_000 })).rejects.toThrow(/signature/);
    await expect(precheckAccountTx(tx(1_500_000))).rejects.toThrow(/insufficient/);
    chain.accountSessionSpent.mockResolvedValue(1_950_000);
    await expect(precheckAccountTx(tx())).rejects.toThrow(/spend cap/);
    chain.accountSessionSpent.mockResolvedValue(0);
    chain.accountBalanceOf.mockImplementation(async (id: string) => (id === me ? 1_000_000 : 4_950_000));
    await expect(precheckAccountTx(tx())).rejects.toThrow(/5 GNOT cap/);
  });
});

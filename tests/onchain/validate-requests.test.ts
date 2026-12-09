import { getAddress, isAddressEqual } from "viem";
import { describe, expect, it } from "vitest";
import type { ExtractedIntent } from "@/lib/extract-intent";
import { TOKENS } from "@/lib/onchain/registry";
import { validateExtraction } from "@/lib/onchain/validate";
import { TX_HASH, VITALIK } from "../../evals/cases";

// What validation turns a good extraction into. Only native coins and the built-in token map
// are used, so nothing here touches the network.
const ok = async (e: ExtractedIntent) => {
  const v = await validateExtraction(e);
  expect(v.issues).toEqual([]);
  return v.request!;
};

describe("validateExtraction: runnable requests", () => {
  it("swap: native coin for a known token", async () => {
    const req = await ok({ intent: "swap", token: "ETH", toToken: "USDC", amount: "1", chain: "Ethereum" });
    expect(req.kind).toBe("swap");
    if (req.kind !== "swap") return;
    expect(req.amount).toBe("1");
    expect(req.tokenIn).toEqual({ type: "native" });
    expect(req.tokenOut.type === "erc20" && isAddressEqual(req.tokenOut.address, TOKENS.ethereum.USDC)).toBe(true);
  });

  it("swap: strips thousands separators from the amount", async () => {
    const req = await ok({ intent: "swap", token: "ETH", toToken: "USDC", amount: "1,500.25", chain: "Ethereum" });
    expect(req.kind === "swap" && req.amount).toBe("1500.25");
  });

  it("swap: native coin to its wrapped token becomes a wrap", async () => {
    const req = await ok({ intent: "swap", token: "ETH", toToken: "WETH", amount: "2", chain: "Ethereum" });
    expect(req).toMatchObject({ kind: "wrap", mode: "wrap", amount: "2" });
  });

  it("swap: wrapped token to its native coin becomes an unwrap", async () => {
    const req = await ok({ intent: "swap", token: "WETH", toToken: "ETH", amount: "2", chain: "Ethereum" });
    expect(req).toMatchObject({ kind: "wrap", mode: "unwrap", amount: "2" });
  });

  it("estimate_swap: defaults to paying, and honours 'receive'", async () => {
    const pay = await ok({ intent: "estimate_swap", token: "ETH", toToken: "USDC", amount: "1", chain: "Base" });
    const receive = await ok({ intent: "estimate_swap", token: "ETH", toToken: "USDC", amount: "1000", amountIs: "receive", chain: "Base" });
    expect(pay).toMatchObject({ kind: "estimate", mode: "pay" });
    expect(receive).toMatchObject({ kind: "estimate", mode: "receive" });
  });

  it("transfer: checksums the recipient", async () => {
    const req = await ok({ intent: "transfer", recipient: VITALIK.toLowerCase(), token: "USDC", amount: "50", chain: "Ethereum" });
    expect(req.kind === "transfer" && req.to).toBe(getAddress(VITALIK));
  });

  it("transfer: tolerates the recipient landing in the address field", async () => {
    const req = await ok({ intent: "transfer", address: VITALIK, token: "ETH", amount: "1", chain: "Ethereum" });
    expect(req.kind === "transfer" && req.to).toBe(VITALIK);
  });

  it("check_balance: all tokens unless one is named, checksummed address", async () => {
    const all = await ok({ intent: "check_balance", address: VITALIK.toLowerCase(), chain: "Ethereum" });
    expect(all).toMatchObject({ kind: "balance", address: VITALIK, token: { type: "all" } });
    const one = await ok({ intent: "check_balance", address: VITALIK, chain: "Ethereum", token: "ETH" });
    expect(one).toMatchObject({ kind: "balance", token: { type: "native" } });
  });

  it("tx_status: moves a hash that landed in the address field", async () => {
    const req = await ok({ intent: "tx_status", address: TX_HASH, chain: "Base" });
    expect(req).toMatchObject({ kind: "tx", hash: TX_HASH });
  });

  it("wrap and unwrap carry their mode and amount", async () => {
    expect(await ok({ intent: "wrap", token: "ETH", amount: "0.5", chain: "Ethereum" })).toMatchObject({ kind: "wrap", mode: "wrap", amount: "0.5" });
    expect(await ok({ intent: "unwrap", token: "WETH", amount: "0.5", chain: "Ethereum" })).toMatchObject({ kind: "wrap", mode: "unwrap" });
  });

  it("switch_chain accepts a name or a chain ID", async () => {
    expect(await ok({ intent: "switch_chain", chain: "Arbitrum" })).toMatchObject({ kind: "switch" });
    const byId = await ok({ intent: "switch_chain", chain: "42161" });
    expect(byId.kind === "switch" && byId.chain.chain.id).toBe(42161);
  });

  it("name_lookup needs only a name or an address", async () => {
    expect(await ok({ intent: "name_lookup", name: "vitalik.eth" })).toMatchObject({ kind: "name", name: "vitalik.eth" });
    expect(await ok({ intent: "name_lookup", address: VITALIK })).toMatchObject({ kind: "name", address: VITALIK });
  });

  it("general conversation produces no request and no issues", async () => {
    expect(await validateExtraction({ intent: "other" })).toEqual({ issues: [] });
  });
});

describe("validateExtraction: questions instead of requests", () => {
  const asks = async (e: ExtractedIntent, text: RegExp) => {
    const v = await validateExtraction(e);
    expect(v.request).toBeUndefined();
    expect(v.issues.join(" ")).toMatch(text);
  };

  it("swap without a source token, destination token, amount or chain", async () => {
    await asks({ intent: "swap", toToken: "USDC", amount: "1", chain: "Base" }, /swap from/i);
    await asks({ intent: "swap", token: "ETH", amount: "1", chain: "Base" }, /swap to/i);
    await asks({ intent: "swap", token: "ETH", toToken: "USDC", chain: "Base" }, /how much/i);
    await asks({ intent: "swap", token: "ETH", toToken: "USDC", amount: "1" }, /which chain/i);
  });

  it("wrap on a chain with no known wrapped token", async () => {
    await asks({ intent: "wrap", amount: "1", chain: "Fantom" }, /wrapped version/i);
  });

  it("amounts must be positive numbers", async () => {
    for (const amount of ["0", "-1", "abc", "1e5", ""]) {
      await asks({ intent: "transfer", recipient: VITALIK, token: "ETH", amount, chain: "Ethereum" }, /amount|how much/i);
    }
  });
});

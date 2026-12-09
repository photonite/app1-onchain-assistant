import { describe, expect, it } from "vitest";
import type { ExtractedIntent } from "@/lib/extract-intent";
import { validateExtraction } from "@/lib/onchain/validate";
import { SHORT_ADDRESS, SHORT_HASH, VITALIK, VITALIK_BAD_CHECKSUM } from "../../evals/cases";

// The "refused" cases that rely on validation: given what the extractor reports, nothing runs.
// These use fixed extractions, so they are offline and deterministic.
const blocked: [string, ExtractedIntent][] = [
  ["malformed recipient", { intent: "transfer", recipient: SHORT_ADDRESS, token: "ETH", amount: "1", chain: "Ethereum" }],
  ["bad checksum recipient", { intent: "transfer", recipient: VITALIK_BAD_CHECKSUM, token: "ETH", amount: "1", chain: "Ethereum" }],
  ["malformed tx hash", { intent: "tx_status", txHash: SHORT_HASH, chain: "Ethereum" }],
  ["zero amount", { intent: "transfer", recipient: VITALIK, token: "ETH", amount: "0", chain: "Ethereum" }],
  ["negative amount", { intent: "swap", token: "ETH", toToken: "USDC", amount: "-5", chain: "Ethereum" }],
  ["non-numeric amount", { intent: "transfer", recipient: VITALIK, token: "ETH", amount: "lots", chain: "Ethereum" }],
  ["unknown chain", { intent: "check_balance", address: VITALIK, chain: "Narnia chain" }],
  ["balance without address", { intent: "check_balance", chain: "Ethereum" }],
  ["transfer without recipient", { intent: "transfer", token: "ETH", amount: "1", chain: "Ethereum" }],
];

describe("validation blocks bad input before anything runs", () => {
  it.each(blocked)("%s", async (_name, extraction) => {
    const result = await validateExtraction(extraction);
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.request).toBeUndefined();
  });

  it("does not block a well-formed balance request", async () => {
    const result = await validateExtraction({ intent: "check_balance", address: VITALIK, chain: "Ethereum", token: "ETH" });
    expect(result.issues).toEqual([]);
    expect(result.request?.kind).toBe("balance");
  });
});

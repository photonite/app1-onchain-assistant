import { describe, expect, it } from "vitest";
import { groundIntent, hasUsefulInfo, intentSchema, needsClarification, type ExtractedIntent } from "@/lib/extract-intent";
import { validateExtraction } from "@/lib/onchain/validate";
import { TX_HASH, VITALIK } from "../../evals/cases";

const INTENTS = ["check_balance", "token_price", "swap", "estimate_swap", "transfer", "tx_status", "switch_chain", "wrap", "unwrap", "name_lookup", "other"] as const;

describe("intentSchema", () => {
  it.each(INTENTS)("accepts %s with every other field omitted", (intent) => {
    expect(intentSchema.parse({ intent })).toEqual({ intent });
  });

  it("accepts a fully populated swap", () => {
    const full = {
      intent: "estimate_swap",
      token: "ETH",
      toToken: "USDC",
      amount: "1.5",
      amountIs: "receive",
      chain: "Base",
      address: VITALIK,
      recipient: VITALIK,
      txHash: TX_HASH,
      name: "vitalik.eth",
      requestedData: ["price"],
      ownWallet: true,
      clarification: "Which chain?",
    };
    expect(intentSchema.parse(full)).toEqual(full);
  });

  it("rejects an unknown intent", () => {
    expect(intentSchema.safeParse({ intent: "approve" }).success).toBe(false);
    expect(intentSchema.safeParse({ intent: "bridge" }).success).toBe(false);
  });

  it("rejects a missing intent", () => {
    expect(intentSchema.safeParse({ token: "ETH" }).success).toBe(false);
  });

  it("rejects wrongly typed fields", () => {
    expect(intentSchema.safeParse({ intent: "swap", amount: 1 }).success).toBe(false); // amount is a string
    expect(intentSchema.safeParse({ intent: "swap", ownWallet: "yes" }).success).toBe(false);
    expect(intentSchema.safeParse({ intent: "swap", requestedData: "price" }).success).toBe(false);
    expect(intentSchema.safeParse({ intent: "estimate_swap", amountIs: "both" }).success).toBe(false);
  });

  it("matches the intents the validator understands", async () => {
    // Every intent in the schema must be handled (or deliberately ignored) without throwing.
    for (const intent of INTENTS) {
      await expect(validateExtraction({ intent } as ExtractedIntent)).resolves.toHaveProperty("issues");
    }
  });
});

describe("groundIntent", () => {
  const conversation = `User: send 1 ETH to ${VITALIK}, check ${TX_HASH} and look up Vitalik.ETH`;
  const base = { intent: "transfer" } as ExtractedIntent;

  it("keeps values that appear in the conversation", () => {
    const got = groundIntent({ ...base, address: VITALIK, recipient: VITALIK, txHash: TX_HASH, name: "vitalik.eth" }, conversation);
    expect(got).toMatchObject({ address: VITALIK, recipient: VITALIK, txHash: TX_HASH, name: "vitalik.eth" });
  });

  it("drops an invented address, recipient, hash or name", () => {
    const other = "0x71C7656EC7ab88b098defB751B7401B5f6d8976F";
    const got = groundIntent(
      { ...base, address: other, recipient: other, txHash: `0x${"cd".repeat(32)}`, name: "nobody.eth" },
      conversation,
    );
    expect(got.address).toBeUndefined();
    expect(got.recipient).toBeUndefined();
    expect(got.txHash).toBeUndefined();
    expect(got.name).toBeUndefined();
  });

  it("matches names case-insensitively but addresses exactly", () => {
    expect(groundIntent({ ...base, name: "VITALIK.eth" }, conversation).name).toBe("VITALIK.eth");
    expect(groundIntent({ ...base, address: VITALIK.toLowerCase() }, conversation).address).toBeUndefined();
  });

  it("does not touch ungrounded fields such as amount, token and chain", () => {
    const got = groundIntent({ ...base, amount: "999", token: "XYZ", chain: "Nowhere" }, conversation);
    expect(got).toMatchObject({ amount: "999", token: "XYZ", chain: "Nowhere" });
  });

  it("does not mutate its input", () => {
    const input = { ...base, address: "0xnot-in-conversation" };
    groundIntent(input, conversation);
    expect(input.address).toBe("0xnot-in-conversation");
  });
});

describe("needsClarification / hasUsefulInfo", () => {
  it("returns the trimmed question for an actionable intent", () => {
    expect(needsClarification({ intent: "swap", clarification: "  How much?  " })).toBe("How much?");
  });

  it("never blocks general conversation", () => {
    expect(needsClarification({ intent: "other", clarification: "Anything else?" })).toBeUndefined();
  });

  it("ignores empty or whitespace-only questions", () => {
    expect(needsClarification({ intent: "swap", clarification: "   " })).toBeUndefined();
    expect(needsClarification({ intent: "swap" })).toBeUndefined();
  });

  it("hasUsefulInfo is true when something concrete was extracted", () => {
    for (const field of [{ address: VITALIK }, { name: "a.eth" }, { recipient: VITALIK }, { txHash: TX_HASH }, { token: "ETH" }, { chain: "Base" }, { requestedData: ["balance"] }]) {
      expect(hasUsefulInfo({ intent: "other", ...field })).toBe(true);
    }
  });

  it("hasUsefulInfo is false for an empty extraction", () => {
    expect(hasUsefulInfo({ intent: "other" })).toBe(false);
    expect(hasUsefulInfo({ intent: "other", requestedData: [] })).toBe(false);
  });
});

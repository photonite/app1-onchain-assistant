import { describe, expect, it } from "vitest";
import { costOf, hasPrice, PRICES_AS_OF, PRICES_USD_PER_MTOK } from "@/lib/pricing";

describe("costOf", () => {
  it("prices input and output separately", () => {
    // Opus 5.5: $4 in, $20 out per million.
    expect(costOf("claude-opus-5-5", { inputTokens: 1_000_000, outputTokens: 0 })).toBeCloseTo(4);
    expect(costOf("claude-opus-5-5", { inputTokens: 0, outputTokens: 1_000_000 })).toBeCloseTo(20);
    expect(costOf("claude-opus-5-5", { inputTokens: 2_000, outputTokens: 500 })).toBeCloseTo(0.008 + 0.01);
  });

  it("is zero for no tokens", () => {
    expect(costOf("claude-sonnet-5-5", {})).toBe(0);
  });

  it("prices each listed model at its own rate", () => {
    const usage = { inputTokens: 10_000, outputTokens: 10_000 };
    expect(costOf("claude-opus-5-5", usage)).toBeCloseTo(0.04 + 0.2);
    expect(costOf("claude-sonnet-5-5", usage)).toBeCloseTo(0.02 + 0.1);
    expect(costOf("claude-haiku-5-5", usage)).toBeCloseTo(0.001 + 0.005);
  });

  it("prices cache reads at the cache-read rate, not the full input rate", () => {
    // 1M input tokens of which 900k were read from cache: 100k at $4 + 900k at $0.20.
    const cost = costOf("claude-opus-5-5", { inputTokens: 1_000_000, cacheReadTokens: 900_000, outputTokens: 0 });
    expect(cost).toBeCloseTo(0.4 + 0.18);
  });

  it("returns null, never a guess, when a needed rate is not published", () => {
    expect(costOf("claude-opus-5-5", { inputTokens: 1000, cacheWriteTokens: 500 })).toBeNull(); // no cache-write rate
    expect(costOf("claude-haiku-5-5", { inputTokens: 1000, cacheReadTokens: 500 })).toBeNull(); // no Haiku cache-read rate
  });

  it("still prices calls that use no cache for those models", () => {
    expect(costOf("claude-haiku-5-5", { inputTokens: 1000, outputTokens: 100 })).not.toBeNull();
  });

  it("returns null for a model that is not in the table", () => {
    expect(costOf("claude-not-a-model", { inputTokens: 1000, outputTokens: 1000 })).toBeNull();
    expect(hasPrice("claude-not-a-model")).toBe(false);
    expect(hasPrice("claude-opus-5-5")).toBe(true);
  });

  it("uses Haiku's higher rate for prompts over 100K tokens", () => {
    const short = costOf("claude-haiku-5-5", { inputTokens: 100_000, outputTokens: 1000 })!;
    const long = costOf("claude-haiku-5-5", { inputTokens: 100_001, outputTokens: 1000 })!;
    expect(short).toBeCloseTo(100_000 * 0.1e-6 + 1000 * 0.5e-6);
    expect(long).toBeCloseTo(100_001 * 0.5e-6 + 1000 * 2.5e-6);
  });

  it("never reports a negative cost, even if cached tokens exceed the input count", () => {
    expect(costOf("claude-opus-5-5", { inputTokens: 100, cacheReadTokens: 500 })!).toBeGreaterThanOrEqual(0);
  });
});

describe("price table", () => {
  it("records its date, and every listed price is positive", () => {
    expect(PRICES_AS_OF).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const [model, p] of Object.entries(PRICES_USD_PER_MTOK)) {
      expect(p.input, model).toBeGreaterThan(0);
      expect(p.output, model).toBeGreaterThan(p.input);
    }
  });
});

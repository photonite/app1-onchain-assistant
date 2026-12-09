import { describe, expect, it } from "vitest";
import type { IntentCase } from "../evals/cases";
import { compareModels, comparisonCalls } from "../scripts/lib/compare";
import { argValue, spendGuard } from "../scripts/lib/guard";
import { SCENARIO_TURNS, scenarioCalls } from "../scripts/lib/scenario";
import { parseUiStream } from "../scripts/lib/stream";

const sse = (...chunks: object[]) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";

describe("spendGuard", () => {
  it("does not proceed without --yes, and says how many calls it would make", () => {
    const g = spendGuard([], "A run", 19);
    expect(g.proceed).toBe(false);
    expect(g.message).toContain("19");
    expect(g.message).toContain("--yes");
  });
  it("proceeds with --yes", () => {
    expect(spendGuard(["--yes"], "A run", 19).proceed).toBe(true);
  });
  it("reads option values", () => {
    expect(argValue(["--runs", "5"], "--runs")).toBe("5");
    expect(argValue([], "--runs")).toBeUndefined();
  });
});

describe("scenario", () => {
  it("is fixed, and counts its calls", () => {
    expect(SCENARIO_TURNS.length).toBeGreaterThanOrEqual(5);
    expect(scenarioCalls()).toBe(SCENARIO_TURNS.length * 3 + 1);
  });
});

describe("parseUiStream", () => {
  it("rebuilds an assistant message from a recorded stream", () => {
    const body = sse(
      { type: "start" },
      { type: "data-models", data: { chat: "Claude Opus 5.5" } },
      { type: "data-onchain", data: { type: "price" } },
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "ETH is " },
      { type: "text-delta", id: "t1", delta: "$3,000." },
      { type: "text-end", id: "t1" },
      { type: "finish" },
    );
    const m = parseUiStream(body, "a1");
    expect(m.role).toBe("assistant");
    expect(m.id).toBe("a1");
    expect(m.parts.map((p) => p.type)).toEqual(["data-models", "data-onchain", "text"]);
    expect(m.parts.find((p) => p.type === "text")).toMatchObject({ text: "ETH is $3,000." });
  });
  it("ignores damaged lines", () => {
    expect(parseUiStream("data: {oops\n\ndata: [DONE]", "a").parts).toEqual([]);
  });
});

describe("compareModels", () => {
  const mk = (id: string, category: IntentCase["category"], heldOut = false): IntentCase => ({
    id, category, heldOut, turns: [{ role: "user", text: id }], expect: { intent: "other", why: "x" },
  });
  const cases = [mk("a", "clear"), mk("b", "refused", true)];

  it("runs every case the same number of times per model and shapes the result", async () => {
    const seen: string[] = [];
    const out = await compareModels({
      models: ["m1", "m2"],
      runs: 2,
      cases,
      extract: async (model, c) => {
        seen.push(`${model}:${c.id}`);
        return { extraction: { intent: "other" }, costUsd: model === "m1" ? 0.01 : 0.001, latencyMs: 100, noResult: false };
      },
      grade: (c) => (c.id === "b" && true ? ["wrong"] : []),
    });
    expect(seen).toHaveLength(comparisonCalls({ models: ["m1", "m2"], runs: 2, cases }));
    expect(out.map((m) => m.model)).toEqual(["m1", "m2"]);
    expect(out[0]).toMatchObject({ runs: 2, attempts: 4, accuracy: 0.5 });
    expect(out[0].byCategory).toEqual({ clear: 1, refused: 0 });
    expect(out[0].costPer1000Turns).toBeCloseTo(10);
    expect(out[1].costPer1000Turns).toBeCloseTo(1);
  });

  it("counts a call with no structured result as a miss and leaves it out of the cost mean", async () => {
    const out = await compareModels({
      models: ["m"],
      runs: 1,
      cases,
      extract: async (_m, c) => ({ extraction: { intent: "other" }, costUsd: c.id === "a" ? 0.002 : null, latencyMs: 50, noResult: c.id === "b" }),
      grade: () => [],
    });
    expect(out[0].accuracy).toBe(0.5);
    expect(out[0].noResultRate).toBe(0.5);
    expect(out[0].costPer1000Turns).toBeCloseTo(2);
  });

  it("aborts when the extractor throws", async () => {
    await expect(
      compareModels({ models: ["m"], runs: 1, cases, extract: async () => { throw new Error("billing"); }, grade: () => [] }),
    ).rejects.toThrow("billing");
  });
});

describe("setups", () => {
  it("names the three setups", async () => {
    const { SETUPS } = await import("../scripts/lib/setups");
    expect(SETUPS.map((s) => s.name)).toEqual(["all-opus", "all-sonnet", "defaults"]);
  });

  it("applies a setup's models and clears any model variable already set", async () => {
    const { applySetup, setupNamed } = await import("../scripts/lib/setups");
    const env: Record<string, string | undefined> = { MODEL_ID: "x", TITLE_MODEL_ID: "y", EXTRACT_MODEL_ID: "z", ANTHROPIC_API_KEY: "k" };
    applySetup(env, setupNamed("all-opus")!);
    expect(env).toEqual({ MODEL_ID: "claude-opus-5-5", ANTHROPIC_API_KEY: "k" });
  });

  it("the defaults setup leaves only the built-in per-task defaults", async () => {
    const { applySetup, setupNamed } = await import("../scripts/lib/setups");
    const env: Record<string, string | undefined> = { MODEL_ID: "x", CHAT_MODEL_ID: "y" };
    applySetup(env, setupNamed("defaults")!);
    expect(env).toEqual({});
  });

  it("puts each setup's log under reports/setups", async () => {
    const { setupLogPath } = await import("../scripts/lib/setups");
    expect(setupLogPath("all-sonnet")).toBe("reports/setups/all-sonnet.jsonl");
  });

  it("returns nothing for an unknown setup", async () => {
    const { setupNamed } = await import("../scripts/lib/setups");
    expect(setupNamed("nope")).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import {
  decide, mean, NOTHING_MEASURED, parseJsonl, percentile, perConversation, perKind, perTurn, renderReport,
  replaceBetweenMarkers, REPORT_END, REPORT_START, summarizeModel, worstCase, type Attempt,
} from "../scripts/lib/report";
import type { CallRecord, TurnRecord } from "../lib/usage-log";

const call = (o: Partial<CallRecord> = {}): CallRecord => ({
  event: "call", ts: "t", conversationId: "c1", turnId: "t1", kind: "chat", model: "claude-opus-5-5",
  status: "ok", inputTokens: 100, outputTokens: 50, costUsd: 0.01, latencyMs: 1000, ...o,
});
const turn = (o: Partial<TurnRecord> = {}): TurnRecord => ({ event: "turn", ts: "t", conversationId: "c1", turnId: "t1", extractMs: 10, lookupMs: 20, ttftMs: 30, totalMs: 40, ...o });

describe("parsing and statistics", () => {
  it("skips damaged and unrelated lines", () => {
    const text = `${JSON.stringify(call())}\nnot json\n{"event":"other"}\n\n${JSON.stringify(turn())}`;
    expect(parseJsonl(text)).toHaveLength(2);
    expect(parseJsonl("")).toEqual([]);
  });
  it("computes nearest-rank percentiles", () => {
    expect(percentile([], 50)).toBeUndefined();
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
    expect(mean([])).toBeUndefined();
    expect(mean([1, 3])).toBe(2);
  });
});

describe("tables", () => {
  it("groups calls by kind and flags unpriced ones", () => {
    const rows = perKind([call(), call({ costUsd: null }), call({ kind: "extract", latencyMs: 200 }), call({ status: "error" })]);
    expect(rows.map((r) => r.kind)).toEqual(["extract", "chat"]);
    const chat = rows.find((r) => r.kind === "chat")!;
    expect(chat.calls).toBe(2);
    expect(chat.unknownCost).toBe(1);
    expect(chat.meanCostUsd).toBeCloseTo(0.01);
  });
  it("sums cost per turn and per conversation", () => {
    const r = [call(), call({ kind: "title" }), call({ turnId: "t2", costUsd: 0.03 }), call({ conversationId: "c2", turnId: "t9", costUsd: null })];
    expect(perTurn(r).find((t) => t.id === "t1")!.costUsd).toBeCloseTo(0.02);
    const c1 = perConversation(r).find((c) => c.id === "c1")!;
    expect(c1.costUsd).toBeCloseTo(0.05);
    expect(perConversation(r).find((c) => c.id === "c2")!.unknownCost).toBe(1);
  });
  it("handles empty input", () => {
    expect(perKind([])).toEqual([]);
    expect(perTurn([])).toEqual([]);
  });
});

describe("worstCase", () => {
  it("bounds by the output price and expects by the measured turn cost", () => {
    const w = worstCase({ model: "claude-opus-5-5", tokensPerDay: 100_000, requestsPerDay: 15, meanTurnCostUsd: 0.02 });
    expect(w.upperBoundUsd).toBeCloseTo(2); // 0.1M tokens x $20
    expect(w.expectedUsd).toBeCloseTo(0.3);
  });
  it("is unknown for an unpriced model or no measurement", () => {
    expect(worstCase({ model: "nope", tokensPerDay: 1, requestsPerDay: 1 })).toEqual({ upperBoundUsd: undefined, expectedUsd: undefined });
  });
});

const attempts = (n: number, ok: number, o: Partial<Attempt> = {}): Attempt[] =>
  Array.from({ length: n }, (_, i) => ({ category: "clear", heldOut: false, ok: i < ok, noResult: false, costUsd: 0.001, latencyMs: 100, ...o }));

describe("model comparison", () => {
  it("summarizes accuracy, subsets, refusals and cost", () => {
    const s = summarizeModel("m", 3, [...attempts(8, 8), ...attempts(2, 1, { category: "refused", heldOut: true })]);
    expect(s.accuracy).toBeCloseTo(0.9);
    expect(s.byCategory.refused).toBe(0.5);
    expect(s.heldOutAccuracy).toBe(0.5);
    expect(s.tunedAccuracy).toBe(1);
    expect(s.costPer1000Turns).toBeCloseTo(1);
  });
  it("leaves cost unknown when any attempt is unpriced", () => {
    expect(summarizeModel("m", 1, [...attempts(2, 2), ...attempts(1, 1, { costUsd: null })]).costPer1000Turns).toBeUndefined();
  });

  const sum = (model: string, accuracy: number, refused: number, cost: number | undefined) =>
    ({ model, runs: 3, attempts: 10, accuracy, byCategory: { refused }, noResultRate: 0, costPer1000Turns: cost }) as ReturnType<typeof summarizeModel>;

  it("picks the cheapest model within 2 points that is not worse on refusals", () => {
    const d = decide([sum("big", 1, 1, 10), sum("mid", 0.98, 1, 3), sum("small", 0.9, 1, 1)]);
    expect(d.qualifying).toEqual(["big", "mid"]);
    expect(d.cheapest).toBe("mid");
  });
  it("refuses a cheaper model that is worse on refused requests", () => {
    const d = decide([sum("big", 1, 1, 10), sum("mid", 0.99, 0.8, 3)]);
    expect(d.qualifying).toEqual(["big"]);
    expect(d.cheapest).toBe("big");
  });
  it("says so when there is nothing to choose from", () => {
    expect(decide([])).toEqual({ qualifying: [] });
    expect(decide([sum("a", 1, 1, undefined)]).cheapest).toBeUndefined();
  });
});

describe("rendering", () => {
  const limits = { tokensPerDay: 100_000, requestsPerDay: 15 };
  it("says nothing was measured when there is no data", () => {
    expect(renderReport({ date: "2026-12-09", usage: [], limits, pricesAsOf: "x" })).toBe(NOTHING_MEASURED);
  });
  it("renders tables with date, models and counts", () => {
    const out = renderReport({ date: "2026-12-09", usage: [call(), call({ kind: "extract" }), turn()], limits, pricesAsOf: "2026-11-03" });
    expect(out).toContain("2026-12-09");
    expect(out).toContain("claude-opus-5-5");
    expect(out).toContain("| Reply |");
    expect(out).toContain("Worst case per visitor");
  });
  it("renders the comparison with the rule's outcome", () => {
    const m = summarizeModel("claude-haiku-5-5", 3, attempts(10, 10, { category: "refused" }));
    const out = renderReport({ date: "d", usage: [], comparison: { date: "2026-12-10", models: [m] }, limits, pricesAsOf: "x" });
    expect(out).toContain("Model comparison");
    expect(out).toContain("3 runs per case");
    expect(out).toContain("Cheapest: `claude-haiku-5-5`");
  });
});

describe("replaceBetweenMarkers", () => {
  const doc = `before\n${REPORT_START}\nold\n${REPORT_END}\nafter`;
  it("replaces the section and keeps the rest", () => {
    const out = replaceBetweenMarkers(doc, "new");
    expect(out).toContain("new");
    expect(out).not.toContain("old");
    expect(out.startsWith("before")).toBe(true);
    expect(out.endsWith("after")).toBe(true);
  });
  it("is idempotent", () => {
    const once = replaceBetweenMarkers(doc, "new");
    expect(replaceBetweenMarkers(once, "new")).toBe(once);
  });
  it("fails clearly when markers are missing", () => {
    expect(() => replaceBetweenMarkers("no markers", "x")).toThrow(/report:start/);
  });
});

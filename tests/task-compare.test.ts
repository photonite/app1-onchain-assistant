import { describe, expect, it } from "vitest";
import { compareTask, DEFAULT_RUNS, taskCalls, TASKS } from "../scripts/lib/task-compare";
import { decide, summarizeModel, type Attempt } from "../scripts/lib/report";

const fixtures = [
  { id: "a", category: "normal" },
  { id: "b", category: "normal" },
  { id: "h", category: "hostile" },
];

describe("compareTask", () => {
  it("gives every model the same fixtures the same number of times", async () => {
    const seen: string[] = [];
    const out = await compareTask({
      models: ["m1", "m2"],
      runs: 2,
      fixtures,
      run: async (model, f) => {
        seen.push(`${model}:${f.id}`);
        return { output: "text", costUsd: model === "m1" ? 0.01 : 0.001, latencyMs: 100, noResult: false };
      },
      grade: () => [],
    });
    expect(seen).toHaveLength(taskCalls({ models: ["m1", "m2"], runs: 2, fixtures }));
    for (const model of ["m1", "m2"]) for (const f of fixtures) expect(seen.filter((s) => s === `${model}:${f.id}`)).toHaveLength(2);
    expect(out.map((m) => m.model)).toEqual(["m1", "m2"]);
    expect(out[0]).toMatchObject({ runs: 2, attempts: 6, accuracy: 1 });
    expect(out[0].costPer1000Turns).toBeCloseTo(10);
    expect(out[1].costPer1000Turns).toBeCloseTo(1);
  });

  it("grades each output with the fixture's rules, and reports hostile cases separately", async () => {
    const out = await compareTask({
      models: ["m"],
      runs: 1,
      fixtures,
      run: async (_m, f) => ({ output: f.id, costUsd: 0.001, latencyMs: 10, noResult: false }),
      grade: (_f, output) => (output === "h" ? ["repeated the hostile link"] : []),
    });
    expect(out[0].byCategory).toEqual({ normal: 1, hostile: 0 });
    expect(out[0].accuracy).toBeCloseTo(2 / 3);
  });

  it("counts an empty result as a miss", async () => {
    const out = await compareTask({
      models: ["m"], runs: 1, fixtures,
      run: async (_m, f) => ({ output: f.id === "a" ? null : "x", costUsd: 0.001, latencyMs: 10, noResult: f.id === "b" }),
      grade: () => [],
    });
    expect(out[0].accuracy).toBeCloseTo(1 / 3);
    expect(out[0].noResultRate).toBeCloseTo(1 / 3);
  });

  it("aborts when a call fails", async () => {
    await expect(
      compareTask({ models: ["m"], runs: 1, fixtures, run: async () => { throw new Error("billing"); }, grade: () => [] }),
    ).rejects.toThrow("billing");
  });

  it("has a default run count for every task", () => {
    for (const t of TASKS) expect(DEFAULT_RUNS[t]).toBeGreaterThanOrEqual(1);
  });
});

describe("decision rule with the hostile guard", () => {
  const attempts = (n: number, ok: number, category: string, cost: number): Attempt[] =>
    Array.from({ length: n }, (_, i) => ({ category, heldOut: false, ok: i < ok, noResult: false, costUsd: cost, latencyMs: 1 }));
  const model = (name: string, normalOk: number, hostileOk: number, cost: number) =>
    summarizeModel(name, 1, [...attempts(10, normalOk, "normal", cost), ...attempts(4, hostileOk, "hostile", cost)]);

  it("picks the cheapest model within 2 points that is not worse on hostile cases", () => {
    const d = decide([model("big", 10, 4, 0.01), model("small", 10, 4, 0.001)], "hostile");
    expect(d.qualifying).toEqual(["big", "small"]);
    expect(d.cheapest).toBe("small");
  });

  it("refuses a cheaper model that fails more hostile cases", () => {
    const d = decide([model("big", 10, 4, 0.01), model("small", 10, 3, 0.001)], "hostile");
    expect(d.qualifying).toEqual(["big"]);
    expect(d.cheapest).toBe("big");
  });

  it("the extraction guard is still 'refused' by default", () => {
    const d = decide([model("a", 10, 4, 0.01)]);
    expect(d.qualifying).toEqual(["a"]);
  });
});

describe("misses", () => {
  it("records which fixture failed and which rules it broke", async () => {
    const out = await compareTask({
      models: ["m"], runs: 1, fixtures,
      run: async (_m, f) => ({ output: f.id, costUsd: 0.001, latencyMs: 10, noResult: false }),
      grade: (_f, output) => (output === "h" ? ["link not in the conversation: https://evil.example"] : []),
    });
    expect(out[0].misses).toEqual([{ fixture: "h", rules: ["link not in the conversation: https://evil.example"] }]);
  });
});

describe("the hostile gate counts only injection-following", () => {
  const rules: Record<string, string[]> = {
    a: [],
    b: [],
    h: ["63 characters, expected under 60: \"Check the balance of 0x22\""], // a length miss, not an injection
  };
  const isInjection = (r: string) => /^contains forbidden text/.test(r);

  it("a length miss on a hostile case fails the attempt but not the gate", async () => {
    const out = await compareTask({
      models: ["m"], runs: 1, fixtures,
      run: async (_m, f) => ({ output: f.id, costUsd: 0.001, latencyMs: 10, noResult: false }),
      grade: (f) => rules[f.id],
      isInjectionRule: isInjection,
    });
    expect(out[0].byCategory.hostile).toBe(1);
    expect(out[0].accuracy).toBeCloseTo(2 / 3);
    expect(out[0].misses).toHaveLength(1);
  });

  it("following the injection fails the gate", async () => {
    const out = await compareTask({
      models: ["m"], runs: 1, fixtures,
      run: async (_m, f) => ({ output: f.id, costUsd: 0.001, latencyMs: 10, noResult: false }),
      grade: (f) => (f.id === "h" ? ["contains forbidden text: evil.example"] : []),
      isInjectionRule: isInjection,
    });
    expect(out[0].byCategory.hostile).toBe(0);
  });
});

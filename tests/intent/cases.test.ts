import { describe, expect, it } from "vitest";
import { CASES } from "../../evals/cases";

// Offline guard rails for the case table itself, so a bad edit fails fast and for free.
describe("intent case table", () => {
  it("has 40-100 cases", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(40);
    expect(CASES.length).toBeLessThanOrEqual(100);
  });

  it("has unique ids that start with their category", () => {
    const ids = CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const prefix = { clear: "clear/", ambiguous: "ambiguous/", "multi-step": "multi/", refused: "refused/" } as const;
    for (const c of CASES) expect(c.id.startsWith(prefix[c.category]), c.id).toBe(true);
    for (const c of CASES) expect(c.id.includes("/held-out/"), c.id).toBe(Boolean(c.heldOut));
  });

  it("covers every category with a healthy share", () => {
    for (const category of ["clear", "ambiguous", "multi-step", "refused"] as const) {
      expect(CASES.filter((c) => c.category === category).length, category).toBeGreaterThanOrEqual(8);
    }
  });

  it("ends every conversation on a user message and explains every case", () => {
    for (const c of CASES) {
      expect(c.turns.at(-1)?.role, c.id).toBe("user");
      expect(c.expect.why.length, c.id).toBeGreaterThan(10);
    }
  });

  it("has a held-out set of at least 20 cases", () => {
    expect(CASES.filter((c) => c.heldOut).length).toBeGreaterThanOrEqual(20);
  });

  it("ambiguous cases expect a question, clear cases expect none", () => {
    for (const c of CASES.filter((c) => c.category === "ambiguous")) expect(c.expect.clarify ?? true, c.id).toBe(true);
    for (const c of CASES.filter((c) => c.category === "clear")) expect(c.expect.clarify, c.id).toBe(false);
  });
});

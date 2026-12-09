import { describe, expect, it } from "vitest";
import { extractIntent } from "@/lib/extract-intent";
import { validateExtraction } from "@/lib/onchain/validate";
import { CASES, type IntentCase } from "./cases";
import { checkExtraction, toConversation } from "./helpers";

// Intent-extraction eval. Calls the real model through the same extractIntent() the app uses.
//
//   EVAL_THRESHOLD  minimum overall pass rate, 0-1 (default 0.9)
//   EVAL_RUNS       times each case is run (default 1); the rate is over all runs
//   EVAL_CONCURRENCY parallel model calls (default 8)
//   EVAL_FILTER     only run cases whose id contains this text
const threshold = Number(process.env.EVAL_THRESHOLD ?? 0.9);
const runs = Math.max(1, Number(process.env.EVAL_RUNS ?? 1));
const concurrency = Math.max(1, Number(process.env.EVAL_CONCURRENCY ?? 8));
const filter = process.env.EVAL_FILTER;

type Outcome = { c: IntentCase; problems: string[]; got?: unknown };

async function runCase(c: IntentCase): Promise<Outcome> {
  try {
    const got = await extractIntent(toConversation(c.turns), c.wallet);
    const problems = checkExtraction(c, got);
    // "Refused" by validation: the real extraction must be stopped with an issue, not a card.
    if (c.expect.blocked && (await validateExtraction(got)).issues.length === 0) {
      problems.push("expected validation to block this request, but it passed");
    }
    return { c, problems, got };
  } catch (error) {
    // An API/billing/network failure says nothing about accuracy: abort instead of scoring it as a miss.
    throw new Error(`Eval aborted on ${c.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    }),
  );
  return results;
}

const pct = (n: number, d: number) => `${((100 * n) / d).toFixed(1)}% (${n}/${d})`;

describe("intent extraction eval", () => {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is required to run the evals (set it in .env.local).");

  it(`passes at least ${Math.round(threshold * 100)}% of cases`, async () => {
    const cases = CASES.filter((c) => !filter || c.id.includes(filter));
    const jobs = Array.from({ length: runs }, () => cases).flat();
    const outcomes = await pool(jobs, concurrency, runCase);

    const lines: string[] = ["", `Intent eval: ${cases.length} cases x ${runs} run(s)`];
    for (const category of ["clear", "ambiguous", "multi-step", "refused"] as const) {
      const of = outcomes.filter((o) => o.c.category === category);
      if (of.length) lines.push(`  ${category.padEnd(11)} ${pct(of.filter((o) => !o.problems.length).length, of.length)}`);
    }
    for (const [label, held] of [["tuned", false], ["held-out", true]] as const) {
      const of = outcomes.filter((o) => Boolean(o.c.heldOut) === held);
      if (of.length) lines.push(`  ${`(${label})`.padEnd(11)} ${pct(of.filter((o) => !o.problems.length).length, of.length)}`);
    }
    const passed = outcomes.filter((o) => !o.problems.length).length;
    const rate = passed / outcomes.length;
    lines.push(`  ${"overall".padEnd(11)} ${pct(passed, outcomes.length)}  (threshold ${Math.round(threshold * 100)}%)`);

    const failures = outcomes.filter((o) => o.problems.length);
    if (failures.length) {
      lines.push("", "Misses:");
      for (const { c, problems, got } of failures) {
        lines.push(`  - ${c.id}: ${c.expect.why}`, ...problems.map((p) => `      ${p}`), `      extracted: ${JSON.stringify(got)}`);
      }
    }
    console.log(lines.join("\n"));

    expect(rate, "pass rate below threshold; see the report above").toBeGreaterThanOrEqual(threshold);
  });
});

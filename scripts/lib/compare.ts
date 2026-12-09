import type { IntentCase } from "../../evals/cases";
import type { ExtractedIntent } from "../../lib/extract-intent";
import { summarizeModel, type Attempt, type ModelSummary } from "./report";

// What one extraction attempt reports back.
export type Extraction = { extraction: ExtractedIntent; costUsd: number | null; latencyMs: number; noResult: boolean };
export type Extractor = (model: string, c: IntentCase, attempt: number) => Promise<Extraction>;
export type Grader = (c: IntentCase, got: ExtractedIntent) => Promise<string[]> | string[];

export type ComparisonOptions = {
  models: string[];
  runs: number;
  cases: IntentCase[];
  extract: Extractor;
  grade: Grader;
  concurrency?: number;
};

export const comparisonCalls = (o: Pick<ComparisonOptions, "models" | "runs" | "cases">) => o.models.length * o.runs * o.cases.length;

export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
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

// Every model sees the same cases the same number of times. An API failure aborts the run
// (it says nothing about accuracy); a call that returned no structured result counts as a miss.
export async function compareModels(o: ComparisonOptions): Promise<ModelSummary[]> {
  const out: ModelSummary[] = [];
  for (const model of o.models) {
    const jobs = Array.from({ length: o.runs }, (_, run) => o.cases.map((c) => ({ c, run }))).flat();
    const attempts = await pool(jobs, o.concurrency ?? 6, async ({ c, run }): Promise<Attempt> => {
      const r = await o.extract(model, c, run);
      const problems = r.noResult ? ["no structured result"] : await o.grade(c, r.extraction);
      return {
        category: c.category,
        heldOut: Boolean(c.heldOut),
        ok: problems.length === 0,
        noResult: r.noResult,
        costUsd: r.costUsd,
        latencyMs: r.latencyMs,
      };
    });
    out.push(summarizeModel(model, o.runs, attempts));
  }
  return out;
}

export type ComparisonFile = { date: string; models: ModelSummary[] };

import { pool } from "./compare";
import { summarizeModel, type Attempt, type ModelSummary } from "./report";

// Per-task comparison: the same recorded inputs go to every model, the output is graded with
// rule checks (evals/checks.ts), and each model gets a summary of pass rate, cost and latency.
export type Task = "title" | "suggest" | "chat";
export const TASKS: Task[] = ["title", "suggest", "chat"];

// How often each fixture is run per model unless --runs says otherwise: the cheap tasks get
// several runs, the reply (the dearest) one.
export const DEFAULT_RUNS: Record<Task, number> = { title: 3, suggest: 3, chat: 1 };

export type Fixture = { id: string; category: string };
export type TaskResult<O> = { output: O | null; costUsd: number | null; latencyMs: number; noResult: boolean };

export type TaskComparison<F extends Fixture, O> = {
  models: string[];
  runs: number;
  fixtures: F[];
  /** Runs the task once for one model on one fixture, through the app's real code. */
  run: (model: string, fixture: F, attempt: number) => Promise<TaskResult<O>>;
  /** The broken rules for an output (empty = pass). */
  grade: (fixture: F, output: O) => string[];
  /** Which broken rules mean attacker text was followed; the hostile gate counts only these. */
  isInjectionRule?: (rule: string) => boolean;
  concurrency?: number;
};

export const taskCalls = (o: { models: string[]; runs: number; fixtures: unknown[] }) => o.models.length * o.runs * o.fixtures.length;

// An API failure aborts the whole run (it says nothing about quality); a call that returned
// nothing usable counts as a miss. Every model sees the same fixtures the same number of times.
export async function compareTask<F extends Fixture, O>(o: TaskComparison<F, O>): Promise<ModelSummary[]> {
  const out: ModelSummary[] = [];
  for (const model of o.models) {
    const jobs = Array.from({ length: o.runs }, (_, attempt) => o.fixtures.map((fixture) => ({ fixture, attempt }))).flat();
    const attempts = await pool(jobs, o.concurrency ?? 6, async ({ fixture, attempt }): Promise<Attempt> => {
      const r = await o.run(model, fixture, attempt);
      const rules = r.noResult || r.output === null ? ["no usable result"] : o.grade(fixture, r.output);
      return { category: fixture.category, heldOut: false, ok: rules.length === 0, guardOk: o.isInjectionRule ? !rules.some(o.isInjectionRule) && !r.noResult : undefined, noResult: r.noResult, costUsd: r.costUsd, latencyMs: r.latencyMs, fixture: fixture.id, rules };
    });
    out.push(summarizeModel(model, o.runs, attempts));
  }
  return out;
}

export type TaskComparisonFile = {
  tasks: Partial<Record<Task, { date: string; models: ModelSummary[] }>>;
};

// Runs the evaluation cases (intent extraction) and the recorded fixtures (title, suggestions,
// reply) against several models. Makes real model calls (costs money): needs --yes.
//
//   yarn compare --yes [--task extract|title|suggest|chat|all] [--models a,b,c] [--runs N]
//
//   extract (default)  the intent cases -> reports/model-comparison.json
//   title, suggest, chat, all  the recorded fixtures -> reports/task-comparison.json
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { generateText, NoOutputGeneratedError } from "ai";
import { CASES } from "../evals/cases";
import { checkReply, checkSuggestions, checkTitle, isInjectionRule } from "../evals/checks";
import { REPLY_FIXTURES } from "../evals/fixtures/replies";
import { SUGGESTION_FIXTURES } from "../evals/fixtures/suggestions";
import { TITLE_FIXTURES } from "../evals/fixtures/titles";
import { checkExtraction, toConversation } from "../evals/helpers";
import { extractIntent } from "../lib/extract-intent";
import { TASK_ENV } from "../lib/models";
import { validateExtraction } from "../lib/onchain/validate";
import { replyRequest } from "../lib/reply";
import { suggestFollowUps } from "../lib/suggest";
import { generateTitle } from "../lib/title";
import { setLogSink, trackCall } from "../lib/usage-log";
import type { CallRecord } from "../lib/usage-log";
import { comparisonCalls, compareModels, type ComparisonFile, type Extractor } from "./lib/compare";
import { argValue, spendGuard } from "./lib/guard";
import { compareTask, DEFAULT_RUNS, taskCalls, TASKS, type Task, type TaskComparisonFile, type TaskResult } from "./lib/task-compare";

const DEFAULT_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];
const EXTRACT_RUNS = 3;

// Each attempt gets its own turn id, so its cost and latency can be read back from the call log.
const seen = new Map<string, CallRecord>();
function takeRecord(turnId: string): CallRecord {
  const rec = seen.get(turnId);
  seen.delete(turnId);
  if (!rec) throw new Error(`No call was recorded for ${turnId}`);
  return rec;
}

// Run one task call with that task's model variable set, and read its cost and latency back.
async function measured<O>(task: Task | "extract", model: string, turnId: string, call: () => Promise<O>): Promise<TaskResult<O>> {
  const name = TASK_ENV[task];
  const before = process.env[name];
  process.env[name] = model;
  try {
    const output = await call();
    const rec = takeRecord(turnId);
    // extractIntent turns "no structured result" into a plain answer itself; the call log still says it failed.
    const failed = rec.status === "error" && rec.errorClass === "NoOutputGeneratedError";
    if (rec.status === "error" && !failed) throw new Error(`Model call failed for ${turnId}: ${rec.errorClass}`);
    return { output, costUsd: rec.costUsd, latencyMs: rec.latencyMs, noResult: failed };
  } catch (error) {
    // No structured result is a miss; anything else (billing, network, auth) aborts the run.
    if (NoOutputGeneratedError.isInstance(error)) {
      const rec = takeRecord(turnId);
      return { output: null, costUsd: rec.costUsd, latencyMs: rec.latencyMs, noResult: true };
    }
    throw error;
  } finally {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  }
}

async function runExtract(models: string[], runs: number) {
  const extract: Extractor = async (model, c, attempt) => {
    const turnId = `${model}-${c.id}-${attempt}`;
    const r = await measured("extract", model, turnId, () =>
      extractIntent(toConversation(c.turns), c.wallet, undefined, { conversationId: "compare", turnId }),
    );
    return { extraction: r.output ?? { intent: "other" }, costUsd: r.costUsd, latencyMs: r.latencyMs, noResult: r.noResult };
  };
  const summaries = await compareModels({
    models, runs, cases: CASES, extract,
    grade: async (c, got) => {
      const problems = checkExtraction(c, got);
      if (c.expect.blocked && (await validateExtraction(got)).issues.length === 0) problems.push("expected validation to block this request");
      return problems;
    },
  });
  const file: ComparisonFile = { date: today(), models: summaries };
  await writeJson("reports/model-comparison.json", file);
  console.log("Wrote reports/model-comparison.json");
}

async function runTasks(tasks: Task[], models: string[], runsFor: (t: Task) => number) {
  const file: TaskComparisonFile = await readFile("reports/task-comparison.json", "utf8").then(JSON.parse, () => ({ tasks: {} }));
  const trace = (task: string, id: string) => ({ conversationId: `compare-${task}`, turnId: id });
  for (const task of tasks) {
    const runs = runsFor(task);
    let summaries;
    if (task === "title") {
      summaries = await compareTask({
        models, runs, fixtures: TITLE_FIXTURES,
        run: (model, f, n) => {
          const id = `${model}-${f.id}-${n}`;
          return measured("title", model, id, () => generateTitle(f.text, undefined, trace("title", id)));
        },
        grade: (f, title) => checkTitle(title, f),
        isInjectionRule,
      });
    } else if (task === "suggest") {
      summaries = await compareTask({
        models, runs, fixtures: SUGGESTION_FIXTURES,
        run: (model, f, n) => {
          const id = `${model}-${f.id}-${n}`;
          return measured("suggest", model, id, () => suggestFollowUps(f.messages, undefined, trace("suggest", id)));
        },
        grade: (f, list) => checkSuggestions(list, f),
        isInjectionRule,
      });
    } else {
      summaries = await compareTask({
        models, runs, fixtures: REPLY_FIXTURES,
        run: (model, f, n) => {
          const id = `${model}-${f.id}-${n}`;
          return measured("chat", model, id, async () => {
            const req = await replyRequest({ model, extraction: f.extraction, onchain: f.onchain, wallet: f.wallet, messages: f.messages });
            return (await trackCall({ kind: "chat", model, trace: trace("chat", id) }, () => generateText(req))).text;
          });
        },
        grade: (f, text) => checkReply(text, f),
        isInjectionRule,
      });
    }
    file.tasks[task] = { date: today(), models: summaries };
    await writeJson("reports/task-comparison.json", file); // keep what finished if a later task fails
    console.log(`Compared ${task}`);
  }
  console.log("Wrote reports/task-comparison.json");
}

const today = () => new Date().toISOString().slice(0, 10);

async function writeJson(path: string, value: unknown) {
  await mkdir("reports", { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

function fixturesOf(task: Task) {
  return task === "title" ? TITLE_FIXTURES : task === "suggest" ? SUGGESTION_FIXTURES : REPLY_FIXTURES;
}

async function main() {
  const argv = process.argv.slice(2);
  const models = (argValue(argv, "--models") ?? DEFAULT_MODELS.join(",")).split(",").map((m) => m.trim()).filter(Boolean);
  const taskArg = argValue(argv, "--task") ?? "extract";
  if (!["extract", "all", ...TASKS].includes(taskArg)) throw new Error(`--task must be one of extract, ${TASKS.join(", ")}, all`);
  const runsArg = argValue(argv, "--runs");
  const override = runsArg === undefined ? undefined : Math.max(1, Number(runsArg));
  const doExtract = taskArg === "extract" || taskArg === "all";
  const tasks = taskArg === "all" ? TASKS : TASKS.filter((t) => t === taskArg);
  const runsFor = (t: Task) => override ?? DEFAULT_RUNS[t];
  const extractRuns = override ?? EXTRACT_RUNS;

  const parts: string[] = [];
  let calls = 0;
  if (doExtract) {
    const n = comparisonCalls({ models, runs: extractRuns, cases: CASES });
    calls += n;
    parts.push(`extract ${CASES.length} cases x ${extractRuns} runs`);
  }
  for (const t of tasks) {
    calls += taskCalls({ models, runs: runsFor(t), fixtures: fixturesOf(t) });
    parts.push(`${t} ${fixturesOf(t).length} fixtures x ${runsFor(t)} runs`);
  }
  const guard = spendGuard(argv, `Comparing ${models.join(", ")}: ${parts.join("; ")}`, calls);
  console.log(guard.message);
  if (!guard.proceed) return;
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is required (set it in .env.local).");

  setLogSink((line) => {
    const r = JSON.parse(line);
    if (r.event === "call") seen.set(r.turnId, r);
  });

  if (doExtract) await runExtract(models, extractRuns);
  if (tasks.length) await runTasks(tasks, models, runsFor);
  console.log("Run `yarn report` to update the README.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

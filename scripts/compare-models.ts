// Runs the intent-evaluation cases against several models and writes reports/model-comparison.json.
// Makes real model calls (costs money): needs --yes.
//
//   yarn compare --yes [--models a,b,c] [--runs 3]
import { mkdir, writeFile } from "node:fs/promises";
import { CASES } from "../evals/cases";
import { checkExtraction, toConversation } from "../evals/helpers";
import { extractIntent } from "../lib/extract-intent";
import { validateExtraction } from "../lib/onchain/validate";
import { setLogSink } from "../lib/usage-log";
import type { CallRecord } from "../lib/usage-log";
import { comparisonCalls, compareModels, type ComparisonFile, type Extractor } from "./lib/compare";
import { argValue, spendGuard } from "./lib/guard";

const DEFAULT_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];

async function main() {
  const argv = process.argv.slice(2);
  const models = (argValue(argv, "--models") ?? DEFAULT_MODELS.join(",")).split(",").map((m) => m.trim()).filter(Boolean);
  const runs = Math.max(1, Number(argValue(argv, "--runs") ?? 3));
  const calls = comparisonCalls({ models, runs, cases: CASES });
  const guard = spendGuard(argv, `Comparing ${models.join(", ")} on ${CASES.length} cases x ${runs} runs`, calls);
  console.log(guard.message);
  if (!guard.proceed) return;

  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is required (set it in .env.local).");

  // Each attempt gets its own turn id, so its cost and latency can be read back from the call log.
  const seen = new Map<string, CallRecord>();
  setLogSink((line) => {
    const r = JSON.parse(line);
    if (r.event === "call") seen.set(r.turnId, r);
  });

  const extract: Extractor = async (model, c, attempt) => {
    process.env.EXTRACT_MODEL_ID = model;
    const turnId = `${model}-${c.id}-${attempt}`;
    const extraction = await extractIntent(toConversation(c.turns), c.wallet, undefined, { conversationId: "compare", turnId });
    const rec = seen.get(turnId);
    seen.delete(turnId);
    if (!rec) throw new Error(`No call was recorded for ${turnId}`);
    // A call that fails for any reason other than "no structured result" is an API problem: abort.
    if (rec.status === "error" && rec.errorClass !== "NoOutputGeneratedError") throw new Error(`Model call failed for ${turnId}: ${rec.errorClass}`);
    return { extraction, costUsd: rec.costUsd, latencyMs: rec.latencyMs, noResult: rec.status === "error" };
  };

  const summaries = await compareModels({
    models,
    runs,
    cases: CASES,
    extract,
    grade: async (c, got) => {
      const problems = checkExtraction(c, got);
      if (c.expect.blocked && (await validateExtraction(got)).issues.length === 0) problems.push("expected validation to block this request");
      return problems;
    },
  });

  const file: ComparisonFile = { date: new Date().toISOString().slice(0, 10), models: summaries };
  await mkdir("reports", { recursive: true });
  await writeFile("reports/model-comparison.json", `${JSON.stringify(file, null, 2)}\n`);
  console.log("Wrote reports/model-comparison.json. Run `yarn report` to update the README.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

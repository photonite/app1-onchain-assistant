// Turns reports/usage.jsonl and reports/model-comparison.json into the README's report section.
// Reads files only; makes no model calls.
//
//   yarn report
import { readFile, writeFile } from "node:fs/promises";
import { PRICES_AS_OF } from "../lib/pricing";
import { LIMITS } from "../lib/usage";
import type { ComparisonFile } from "./lib/compare";
import { parseJsonl, renderReport, replaceBetweenMarkers, type SetupRun } from "./lib/report";
import { SETUPS } from "./lib/setups";
import type { TaskComparisonFile } from "./lib/task-compare";

const read = (path: string) => readFile(path, "utf8").catch(() => undefined);

async function main() {
  const usageText = await read("reports/usage.jsonl");
  const comparisonText = await read("reports/model-comparison.json");
  const taskText = await read("reports/task-comparison.json");
  const setups: SetupRun[] = [];
  for (const setup of SETUPS) {
    const text = await read(`reports/setups/${setup.name}.jsonl`);
    if (text) setups.push({ name: setup.name, description: setup.description, records: parseJsonl(text) });
  }
  const body = renderReport({
    date: new Date().toISOString().slice(0, 10),
    usage: usageText ? parseJsonl(usageText) : [],
    tasks: taskText ? (JSON.parse(taskText) as TaskComparisonFile).tasks : undefined,
    setups,
    comparison: comparisonText ? (JSON.parse(comparisonText) as ComparisonFile) : undefined,
    limits: { tokensPerDay: LIMITS.tokens, requestsPerDay: LIMITS.requests },
    pricesAsOf: PRICES_AS_OF,
  });
  const readme = await readFile("README.md", "utf8");
  await writeFile("README.md", replaceBetweenMarkers(readme, body));
  console.log("Updated the report section of README.md");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

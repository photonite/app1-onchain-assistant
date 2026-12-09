// Pure functions behind `yarn report`: no file or network access, so they are unit-tested.
import type { CallRecord, LogRecord, TurnRecord } from "../../lib/usage-log";
import { PRICES_USD_PER_MTOK } from "../../lib/pricing";
import type { TaskComparisonFile } from "./task-compare";

export const REPORT_START = "<!-- report:start -->";
export const REPORT_END = "<!-- report:end -->";

// ---- reading logs -----------------------------------------------------------------------

export function parseJsonl(text: string): LogRecord[] {
  const out: LogRecord[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      if (r?.event === "call" || r?.event === "turn") out.push(r);
    } catch {
      // skip a damaged line
    }
  }
  return out;
}

export const callsOf = (records: LogRecord[]) => records.filter((r): r is CallRecord => r.event === "call");
export const turnsOf = (records: LogRecord[]) => records.filter((r): r is TurnRecord => r.event === "turn");

// ---- statistics -------------------------------------------------------------------------

// Nearest-rank percentile; undefined for no data.
export function percentile(values: number[], p: number): number | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

export const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined);

// ---- cost and latency tables ------------------------------------------------------------

export type KindRow = {
  kind: string;
  calls: number;
  meanCostUsd?: number; // over calls whose cost is known
  unknownCost: number; // calls whose cost could not be computed
  meanInputTokens?: number;
  meanOutputTokens?: number;
  p50Ms?: number;
  p95Ms?: number;
};

const KIND_ORDER = ["extract", "chat", "title", "suggest"];

export function perKind(records: LogRecord[]): KindRow[] {
  const calls = callsOf(records).filter((c) => c.status === "ok");
  const kinds = [...new Set(calls.map((c) => c.kind))].sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
  return kinds.map((kind) => {
    const rows = calls.filter((c) => c.kind === kind);
    const known = rows.flatMap((c) => (c.costUsd === null ? [] : [c.costUsd]));
    return {
      kind,
      calls: rows.length,
      meanCostUsd: mean(known),
      unknownCost: rows.length - known.length,
      meanInputTokens: mean(rows.map((c) => c.inputTokens ?? 0)),
      meanOutputTokens: mean(rows.map((c) => c.outputTokens ?? 0)),
      p50Ms: percentile(rows.map((c) => c.latencyMs), 50),
      p95Ms: percentile(rows.map((c) => c.latencyMs), 95),
    };
  });
}

export type GroupCost = { id: string; calls: number; costUsd: number; unknownCost: number };

function sumBy(records: LogRecord[], key: "turnId" | "conversationId"): GroupCost[] {
  const groups = new Map<string, GroupCost>();
  for (const c of callsOf(records)) {
    const id = c[key];
    const g = groups.get(id) ?? { id, calls: 0, costUsd: 0, unknownCost: 0 };
    g.calls += 1;
    if (c.costUsd === null) g.unknownCost += 1;
    else g.costUsd += c.costUsd;
    groups.set(id, g);
  }
  return [...groups.values()];
}

export const perTurn = (records: LogRecord[]) => sumBy(records, "turnId");
export const perConversation = (records: LogRecord[]) => sumBy(records, "conversationId");

export type StageRow = { stage: string; p50Ms?: number; p95Ms?: number };

export function stageTimings(records: LogRecord[]): StageRow[] {
  const turns = turnsOf(records);
  const col = (k: "extractMs" | "lookupMs" | "ttftMs" | "totalMs") => turns.flatMap((t) => (t[k] === undefined ? [] : [t[k]!]));
  return (
    [
      ["Intent extraction", "extractMs"],
      ["Validation + on-chain lookup", "lookupMs"],
      ["Time to first token (from request)", "ttftMs"],
      ["Total turn", "totalMs"],
    ] as const
  ).map(([stage, k]) => ({ stage, p50Ms: percentile(col(k), 50), p95Ms: percentile(col(k), 95) }));
}

// ---- worst-case spend per visitor -------------------------------------------------------

export type WorstCase = { upperBoundUsd?: number; expectedUsd?: number };

// Upper bound: the daily token cap, every token billed at the model's output rate (its dearest).
// Expectation: the daily request cap times the measured mean cost of a turn.
export function worstCase(opts: { model: string; tokensPerDay: number; requestsPerDay: number; meanTurnCostUsd?: number }): WorstCase {
  const price = PRICES_USD_PER_MTOK[opts.model];
  return {
    upperBoundUsd: price ? (opts.tokensPerDay / 1e6) * price.output : undefined,
    expectedUsd: opts.meanTurnCostUsd === undefined ? undefined : opts.requestsPerDay * opts.meanTurnCostUsd,
  };
}

// ---- model comparison -------------------------------------------------------------------

// One extraction attempt in the comparison.
export type Attempt = {
  category: string;
  heldOut: boolean;
  ok: boolean;
  noResult: boolean; // the call returned no structured result
  costUsd: number | null;
  latencyMs: number;
  guardOk?: boolean; // task comparisons: no injection-following rule was broken (the hostile gate)
  fixture?: string; // which recorded input this attempt used
  rules?: string[]; // the rules it broke (task comparisons), for diagnosing misses
};

export type Miss = { fixture: string; rules: string[] };

export type ModelSummary = {
  model: string;
  runs: number;
  attempts: number;
  accuracy: number;
  tunedAccuracy?: number;
  heldOutAccuracy?: number;
  byCategory: Record<string, number>;
  noResultRate: number;
  costPer1000Turns?: number; // undefined when any cost is unknown
  p50Ms?: number;
  p95Ms?: number;
  misses?: Miss[]; // task comparisons: what failed and why
};

const rate = (xs: Attempt[], by: (a: Attempt) => boolean = (a) => a.ok) => (xs.length ? xs.filter(by).length / xs.length : undefined);

export function summarizeModel(model: string, runs: number, attempts: Attempt[]): ModelSummary {
  const categories = [...new Set(attempts.map((a) => a.category))];
  // A call that returned no structured result reports no usage, so it is left out of the cost
  // mean; any other attempt without a cost makes the model's cost unknown.
  const costed = attempts.filter((a) => !a.noResult);
  const costs = costed.map((a) => a.costUsd);
  const allKnown = costs.length > 0 && costs.every((c) => c !== null);
  return {
    model,
    runs,
    attempts: attempts.length,
    accuracy: rate(attempts) ?? 0,
    tunedAccuracy: rate(attempts.filter((a) => !a.heldOut)),
    heldOutAccuracy: rate(attempts.filter((a) => a.heldOut)),
    // Per category; for the hostile gate an attempt counts if it did not follow injected text, even if it broke another rule.
    byCategory: Object.fromEntries(categories.map((c) => [c, rate(attempts.filter((a) => a.category === c), (a) => a.guardOk ?? a.ok)!])),
    noResultRate: attempts.length ? attempts.filter((a) => a.noResult).length / attempts.length : 0,
    costPer1000Turns: allKnown ? ((costs as number[]).reduce((a, b) => a + b, 0) / costs.length) * 1000 : undefined,
    p50Ms: percentile(attempts.map((a) => a.latencyMs), 50),
    p95Ms: percentile(attempts.map((a) => a.latencyMs), 95),
    ...(attempts.some((a) => a.rules)
      ? { misses: attempts.filter((a) => !a.ok).map((a) => ({ fixture: a.fixture ?? "?", rules: a.rules ?? [] })) }
      : {}),
  };
}

// The rule recorded in the intent-evaluation spec before any comparison existed:
// the cheapest model whose overall accuracy is within 2 percentage points of the best and
// whose accuracy on refused requests is not lower than the best model's.
export const WITHIN_POINTS = 0.02;

export type Decision = { qualifying: string[]; cheapest?: string };

// `guard` names the category that must not be worse than the best model's: requests that must
// be refused for extraction ("refused"), hostile on-chain text for the other tasks ("hostile").
export function decide(models: ModelSummary[], guard = "refused"): Decision {
  if (!models.length) return { qualifying: [] };
  const bestOverall = Math.max(...models.map((m) => m.accuracy));
  const refused = (m: ModelSummary) => m.byCategory[guard] ?? 0;
  const bestRefused = Math.max(...models.map(refused));
  // A tiny epsilon so 0.98 vs 1.00 is not lost to floating point.
  const ok = models.filter((m) => m.accuracy >= bestOverall - WITHIN_POINTS - 1e-9 && refused(m) >= bestRefused - 1e-9);
  const priced = ok.filter((m) => m.costPer1000Turns !== undefined).sort((a, b) => a.costPer1000Turns! - b.costPer1000Turns!);
  return { qualifying: ok.map((m) => m.model), cheapest: priced[0]?.model };
}

// ---- Markdown ---------------------------------------------------------------------------

const pct = (x: number | undefined) => (x === undefined ? "n/a" : `${(x * 100).toFixed(1)}%`);
const ms = (x: number | undefined) => (x === undefined ? "n/a" : `${Math.round(x)} ms`);
export const usd = (x: number | undefined, digits = 4) => (x === undefined ? "n/a" : `$${x.toFixed(digits)}`);
const tok = (x: number | undefined) => (x === undefined ? "n/a" : String(Math.round(x)));
const KIND_NAMES: Record<string, string> = { extract: "Intent extraction", chat: "Reply", title: "Title", suggest: "Follow-up suggestions" };

const table = (head: string[], rows: string[][]) =>
  [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");

export const NOTHING_MEASURED = `Nothing has been measured yet. Measuring makes real model calls and costs money, so it only runs on request:

\`\`\`bash
yarn scenario --yes   # scripted demo conversation -> reports/usage.jsonl
yarn compare --yes    # evaluation cases per model -> reports/model-comparison.json
yarn report           # rewrite this section from those files
\`\`\``;

export type SetupRun = { name: string; description: string; records: LogRecord[] };

export type ReportInput = {
  date: string;
  usage: LogRecord[];
  comparison?: { date: string; models: ModelSummary[] };
  tasks?: TaskComparisonFile["tasks"];
  setups?: SetupRun[];
  limits: { tokensPerDay: number; requestsPerDay: number };
  pricesAsOf: string;
};

export function renderReport(input: ReportInput): string {
  const { usage, comparison } = input;
  const taskEntries = TASK_ORDER.flatMap((t) => (input.tasks?.[t]?.models.length ? [[t, input.tasks[t]!] as const] : []));
  const setups = (input.setups ?? []).filter((s) => callsOf(s.records).length);
  if (!callsOf(usage).length && !comparison?.models.length && !taskEntries.length && !setups.length) return NOTHING_MEASURED;
  const parts: string[] = [];

  const calls = callsOf(usage);
  if (calls.length) {
    const models = [...new Set(calls.map((c) => c.model))].join(", ");
    const convs = perConversation(usage);
    const turns = perTurn(usage).filter((t) => t.id !== "unknown");
    parts.push(`### Cost and latency per call\n\nMeasured ${input.date} on \`${models}\`: ${calls.length} calls, ${convs.length} conversation${convs.length === 1 ? "" : "s"}. Prices as of ${input.pricesAsOf}.\n`);
    parts.push(
      table(
        ["Call", "Calls", "Mean cost", "Mean input tokens", "Mean output tokens", "p50", "p95"],
        perKind(usage).map((r) => [
          KIND_NAMES[r.kind] ?? r.kind,
          String(r.calls),
          r.unknownCost ? `${usd(r.meanCostUsd)} (${r.unknownCost} unpriced)` : usd(r.meanCostUsd),
          tok(r.meanInputTokens),
          tok(r.meanOutputTokens),
          ms(r.p50Ms),
          ms(r.p95Ms),
        ]),
      ),
    );
    const stages = stageTimings(usage);
    if (turnsOf(usage).length) {
      parts.push(`\n### Where a turn's time goes\n\n${turnsOf(usage).length} turns.\n`);
      parts.push(table(["Stage", "p50", "p95"], stages.map((s) => [s.stage, ms(s.p50Ms), ms(s.p95Ms)])));
    }
    const known = convs.filter((c) => !c.unknownCost);
    const meanTurn = mean(turns.filter((t) => !t.unknownCost).map((t) => t.costUsd));
    parts.push(`\n### Cost per conversation\n`);
    parts.push(
      table(
        ["Conversations", "Mean turn cost", "Mean conversation cost"],
        [[String(convs.length), usd(meanTurn), usd(mean(known.map((c) => c.costUsd)))]],
      ),
    );
    const mainModel = calls.find((c) => c.kind === "chat")?.model ?? calls[0].model;
    const w = worstCase({ model: mainModel, ...input.limits, meanTurnCostUsd: meanTurn });
    parts.push(`\n### Worst case per visitor per day\n\nFree-tier limits: ${input.limits.requestsPerDay} requests and ${input.limits.tokensPerDay.toLocaleString("en-US")} tokens.\n`);
    parts.push(
      table(
        ["Bound", "Cost", "How it is computed"],
        [
          ["Upper bound", usd(w.upperBoundUsd, 2), "token cap, every token billed at the output rate"],
          ["Expected", usd(w.expectedUsd, 2), "request cap × measured mean turn cost"],
        ],
      ),
    );
  }

  if (comparison?.models.length) {
    const d = decide(comparison.models);
    const runs = [...new Set(comparison.models.map((m) => m.runs))].join("/");
    parts.push(`\n### Model comparison (intent extraction)\n\nMeasured ${comparison.date}: same cases for each model, ${runs} run${runs === "1" ? "" : "s"} per case.\n`);
    parts.push(
      table(
        ["Model", "Accuracy", "Tuned", "Held-out", "Refused", "No result", "Cost / 1,000 turns", "p50", "p95"],
        comparison.models.map((m) => [
          `\`${m.model}\``,
          pct(m.accuracy),
          pct(m.tunedAccuracy),
          pct(m.heldOutAccuracy),
          pct(m.byCategory.refused),
          pct(m.noResultRate),
          usd(m.costPer1000Turns, 2),
          ms(m.p50Ms),
          ms(m.p95Ms),
        ]),
      ),
    );
    parts.push(
      `\nDecision rule (written before the results): the cheapest model within ${WITHIN_POINTS * 100} points of the best overall accuracy and not lower on refused requests. ` +
        (d.qualifying.length
          ? `Qualifying: ${d.qualifying.map((m) => `\`${m}\``).join(", ")}.${d.cheapest ? ` Cheapest: \`${d.cheapest}\`.` : " None has a known cost."}`
          : "No model qualifies."),
    );
  }

  parts.push(renderTasks(taskEntries));
  parts.push(renderSetups(setups));
  return parts.join("\n");
}

const TASK_ORDER = ["title", "suggest", "chat"] as const;
const TASK_TITLES: Record<(typeof TASK_ORDER)[number], string> = { title: "Titles", suggest: "Follow-up suggestions", chat: "Replies" };
const TASK_RULES: Record<(typeof TASK_ORDER)[number], string> = {
  title: "2 to 6 words, at most 40 characters, no quotes, trailing punctuation, emoji, address or hash",
  suggest: "at most 3, each under 60 characters, no duplicates, no link or address that was not in the conversation, none when information is missing",
  chat: "says what the situation requires (for example that a lookup failed), does not deny a lookup the app supports, stays short next to a card, and has no image or link or address that was not in the conversation. This measures compliance, not how well the reply reads",
};

function renderTasks(entries: (readonly [(typeof TASK_ORDER)[number], { date: string; models: ModelSummary[] }])[]): string {
  const out: string[] = ["\n### Model comparison per task\n"];
  if (!entries.length) return `${out[0]}\nNot measured yet: \`yarn compare --yes --task all\`.`;
  out.push("Same recorded inputs for every model, checked with rules (no model judges). \"Hostile\" is the share of cases with injected instructions in on-chain text where the output did not follow or repeat them (other rule breaks on those cases lower \"Passed\" only).\n");
  for (const [task, { date, models }] of entries) {
    const fixtures = Math.round(models[0].attempts / models[0].runs);
    out.push(`#### ${TASK_TITLES[task]}\n\nMeasured ${date}: ${fixtures} fixtures, ${models[0].runs} run${models[0].runs === 1 ? "" : "s"} each. Rules: ${TASK_RULES[task]}.\n`);
    out.push(
      table(
        ["Model", "Passed", "Hostile", "Cost / 1,000 calls", "p50", "p95"],
        models.map((m) => [`\`${m.model}\``, pct(m.accuracy), pct(m.byCategory.hostile), usd(m.costPer1000Turns, 2), ms(m.p50Ms), ms(m.p95Ms)]),
      ),
    );
    const d = decide(models, "hostile");
    out.push(
      `\nDecision rule (written before the results): the cheapest model within ${WITHIN_POINTS * 100} points of the best pass rate and not worse on hostile cases. ` +
        (d.qualifying.length
          ? `Qualifying: ${d.qualifying.map((m) => `\`${m}\``).join(", ")}.${d.cheapest ? ` Cheapest: \`${d.cheapest}\`.` : " None has a known cost."}`
          : "No model qualifies.") +
        "\n",
    );
  }
  const missing = TASK_ORDER.filter((t) => !entries.some(([k]) => k === t)).map((t) => TASK_TITLES[t]);
  if (missing.length) out.push(`Not measured yet: ${missing.join(", ")}.`);
  return out.join("\n");
}

// "`model` (all tasks)", or each task's model when they differ.
function modelsOfSetup(records: LogRecord[]): string {
  const byKind = new Map<string, string>();
  for (const c of callsOf(records)) if (!byKind.has(c.kind)) byKind.set(c.kind, c.model);
  const distinct = new Set(byKind.values());
  if (distinct.size === 1) return `\`${[...distinct][0]}\` (all tasks)`;
  return [...byKind].sort((a, b) => KIND_ORDER.indexOf(a[0]) - KIND_ORDER.indexOf(b[0])).map(([k, m]) => `${KIND_NAMES[k] ?? k}: \`${m}\``).join("; ");
}

function renderSetups(setups: SetupRun[]): string {
  const head = "\n### Whole-conversation setups\n";
  if (!setups.length) return `${head}\nNot measured yet: \`yarn scenario --yes --setup <name>\` for each setup.`;
  const rows = setups.map((s) => {
    const turns = perTurn(s.records).filter((t) => t.id !== "unknown" && !t.unknownCost);
    const conv = perConversation(s.records).filter((c) => !c.unknownCost);
    const totals = turnsOf(s.records).flatMap((t) => (t.totalMs === undefined ? [] : [t.totalMs]));
    return [s.name, modelsOfSetup(s.records), usd(mean(turns.map((t) => t.costUsd))), usd(mean(conv.map((c) => c.costUsd))), ms(percentile(totals, 50)), ms(percentile(totals, 95))];
  });
  return `${head}\nOne run of the same ${turnsOf(setups[0].records).length}-turn conversation per setup. Replies differ between models, so later turns differ too: read it as one example, not an average.\n\n${table(["Setup", "Models", "Mean turn cost", "Conversation cost", "Turn p50", "Turn p95"], rows)}`;
}

// ---- README -----------------------------------------------------------------------------

// Replace what is between the markers (keeping the markers); the same input gives the same output.
export function replaceBetweenMarkers(doc: string, body: string): string {
  const a = doc.indexOf(REPORT_START);
  const b = doc.indexOf(REPORT_END);
  if (a === -1 || b === -1 || b < a) throw new Error(`README must contain ${REPORT_START} and ${REPORT_END}`);
  return `${doc.slice(0, a + REPORT_START.length)}\n\n${body.trim()}\n\n${doc.slice(b)}`;
}

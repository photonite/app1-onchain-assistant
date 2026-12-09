// Pure functions behind `yarn report`: no file or network access, so they are unit-tested.
import type { CallRecord, LogRecord, TurnRecord } from "../../lib/usage-log";
import { PRICES_USD_PER_MTOK } from "../../lib/pricing";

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
};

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
};

const rate = (xs: Attempt[]) => (xs.length ? xs.filter((a) => a.ok).length / xs.length : undefined);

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
    byCategory: Object.fromEntries(categories.map((c) => [c, rate(attempts.filter((a) => a.category === c))!])),
    noResultRate: attempts.length ? attempts.filter((a) => a.noResult).length / attempts.length : 0,
    costPer1000Turns: allKnown ? ((costs as number[]).reduce((a, b) => a + b, 0) / costs.length) * 1000 : undefined,
    p50Ms: percentile(attempts.map((a) => a.latencyMs), 50),
    p95Ms: percentile(attempts.map((a) => a.latencyMs), 95),
  };
}

// The rule recorded in the intent-evaluation spec before any comparison existed:
// the cheapest model whose overall accuracy is within 2 percentage points of the best and
// whose accuracy on refused requests is not lower than the best model's.
export const WITHIN_POINTS = 0.02;

export type Decision = { qualifying: string[]; cheapest?: string };

export function decide(models: ModelSummary[]): Decision {
  if (!models.length) return { qualifying: [] };
  const bestOverall = Math.max(...models.map((m) => m.accuracy));
  const refused = (m: ModelSummary) => m.byCategory.refused ?? 0;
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

export type ReportInput = {
  date: string;
  usage: LogRecord[];
  comparison?: { date: string; models: ModelSummary[] };
  limits: { tokensPerDay: number; requestsPerDay: number };
  pricesAsOf: string;
};

export function renderReport(input: ReportInput): string {
  const { usage, comparison } = input;
  if (!callsOf(usage).length && !comparison?.models.length) return NOTHING_MEASURED;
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
  return parts.join("\n");
}

// ---- README -----------------------------------------------------------------------------

// Replace what is between the markers (keeping the markers); the same input gives the same output.
export function replaceBetweenMarkers(doc: string, body: string): string {
  const a = doc.indexOf(REPORT_START);
  const b = doc.indexOf(REPORT_END);
  if (a === -1 || b === -1 || b < a) throw new Error(`README must contain ${REPORT_START} and ${REPORT_END}`);
  return `${doc.slice(0, a + REPORT_START.length)}\n\n${body.trim()}\n\n${doc.slice(b)}`;
}

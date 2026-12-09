// What a model call costs, in US dollars, from the token counts the API reports.
//
// Prices are US dollars per million tokens, Anthropic first-party API rates.
// Source: the Claude API reference's model table (cached 2026-11-03). Update PRICES_AS_OF when
// you refresh them from the official price list, and keep this file the only place they live.
//
// Only rates that are published are listed. A rate left out (cache writes everywhere, and the
// cache-read rate for Haiku 5.5) is never estimated: a call that needs it has an unknown cost.
export const PRICES_AS_OF = "2026-11-03";
export const PRICES_SOURCE = "Anthropic first-party API rates (Claude API model table, cached 2026-11-03)";

type Rates = { input: number; output: number; cacheRead?: number; cacheWrite?: number };
type Price = Rates & {
  // A higher rate once a single prompt is longer than this many input tokens.
  longPrompt?: { aboveInputTokens: number; input: number; output: number };
};

export const PRICES_USD_PER_MTOK: Record<string, Price> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, longPrompt: { aboveInputTokens: 100_000, input: 0.5, output: 2.5 } },
};

export type CallUsage = {
  inputTokens?: number; // all input tokens, cached or not
  outputTokens?: number; // all output tokens, reasoning included
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
};

export const hasPrice = (model: string) => model in PRICES_USD_PER_MTOK;

// Dollars for one call, or null when the model is not in the table or a needed rate is not published.
export function costOf(model: string, usage: CallUsage): number | null {
  const price = PRICES_USD_PER_MTOK[model];
  if (!price) return null;

  const input = usage.inputTokens ?? 0;
  const output = usage.outputTokens ?? 0;
  const read = usage.cacheReadTokens ?? 0;
  const write = usage.cacheWriteTokens ?? 0;
  const plain = Math.max(0, input - read - write);

  if ((read > 0 && price.cacheRead === undefined) || (write > 0 && price.cacheWrite === undefined)) return null;

  const long = price.longPrompt && input > price.longPrompt.aboveInputTokens ? price.longPrompt : undefined;
  const inputRate = long?.input ?? price.input;
  const outputRate = long?.output ?? price.output;

  const dollars =
    (plain * inputRate + read * (price.cacheRead ?? 0) + write * (price.cacheWrite ?? 0) + output * outputRate) / 1_000_000;
  return dollars;
}

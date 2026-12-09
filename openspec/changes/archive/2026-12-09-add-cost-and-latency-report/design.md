# Design

## Context

Model calls are made in four places: intent extraction (`generateText`, every message), the chat reply (`streamText`), the title (`generateText`, first message) and follow-up suggestions (`generateText`, after each reply). The last two are separate HTTP routes called by the browser after the reply. All use one constant model ID. The only accounting is `recordUsage`, which adds `totalTokens` to a per-IP/wallet counter and does nothing when limits are off. The chat request body already carries the conversation `id` (sent by the AI SDK transport); the title and suggestions requests do not. The AI SDK reports usage as input, output, cache-read and cache-write tokens. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- One measured, repeatable story: cost and latency per turn, per conversation and per model, plus accuracy per model.
- No message content in any log line.
- Tests and CI never spend money.

**Non-Goals:**
- Dashboards, an in-app usage panel, OpenTelemetry or a hosted tracing backend.
- Per-user attribution or billing; cost-based free-tier limits (the token cap in `usage-limits` stays as is).
- Changing the default model or the prompts.

## Decisions

**1. Model from environment, one function.** `lib/models.ts` exposes `modelFor(kind)`; `kind` is `extract | chat | title | suggest`. `MODEL_ID` (default the current model) applies to all; `EXTRACT_MODEL_ID` overrides extraction only. The sampling-parameter rule in `lib/config.ts` becomes a function of the resolved model, because calls can now use different models. Alternatives: a variable per kind (more knobs than the comparison needs); a request-supplied model (rejected: a visitor could pick the priciest model).

**2. Log sink: JSON lines to a file or stdout.** `USAGE_LOG` is a file path, `stdout`, or unset (off). A file serves scripted runs and local work; stdout serves serverless logs where the filesystem is read-only. Writes are best-effort and never throw into a request. Alternatives: Redis (adds an always-on dependency and no way to share results with a reader), OpenTelemetry (more moving parts than four calls per turn justify).

**3. A tracking wrapper, separate from the limiter.** `usage-log.ts` records a call from its `usage`, latency and status; for streams, from `onChunk` (first chunk gives time to first token), `onFinish`, `onAbort` and `onError`. It does not touch `recordUsage`, so logging works when limits are off and the limiter keeps its own counter. Alternative: derive logs inside `recordUsage` (rejected: it exits early when limits are off and only sees a token total).

**4. IDs from data the browser already has.** Conversation ID is the chat `id`; the title and suggestion requests start sending it. Turn ID is the ID of the latest user message in the request (the title uses the first user message's ID). Both are validated as short `[A-Za-z0-9_-]` strings; otherwise they are recorded as `unknown`. No server-generated ID has to travel back to the browser. Regenerating a reply reuses the user message ID, so its calls group under the same turn, which is acceptable.

**5. Price table in one dated file.** `lib/pricing.ts` holds USD per million tokens (input, output, cache read, cache write) per model, with `source` and `asOf`. `costOf(model, usage)` returns a number or `null`. Prices are copied from the official price list when the file is written, never from memory.

**6. Stage timings per turn.** The chat route records start/end marks around extraction, validation + lookup, and the reply, and writes one `turn` line (`extractMs`, `lookupMs`, `ttftMs`, `totalMs`). This attributes latency to non-model work too, which per-call lines cannot.

**7. Scripts and outputs.** `scripts/scenario.ts` replays a fixed conversation through the real `/api/chat`, `/api/suggestions` and `/api/title` handlers (called as functions with `Request` objects, so no server is needed) and writes `reports/usage.jsonl`. `scripts/compare-models.ts` runs the evaluation cases with `EXTRACT_MODEL_ID` set per model and writes `reports/model-comparison.json`. `scripts/report.ts` reads both and rewrites the sections between `<!-- report:start -->` and `<!-- report:end -->` in the README. Pure functions (percentiles, grouping, worst-case spend, the decision rule, Markdown rendering, marker replacement) live in `scripts/lib/` and are unit-tested. Scripts run with `tsx` (new dev dependency) so they can use the project's `@/` imports.

**7a. Spend guard.** `scenario` and `compare-models` print how many model calls they will make and exit unless `--yes` is passed, so nothing spends money by accident, and tests never call them.

**8. Worst-case spend per visitor.** Two numbers, both from the price table: an upper bound (daily token cap multiplied by the model's output price, the dearest rate) and an expectation (daily request cap multiplied by the measured mean cost of a turn).

**9. Decision rule fixed in the spec.** The rule (cheapest model within 2 points of the best overall accuracy and not lower on refused requests) is written in the `intent-evaluation` delta before any comparison exists, and `report.ts` implements exactly it.

**10. README section starts honest.** Until measurements exist, the marked section says nothing has been measured and shows the commands; it never contains placeholder numbers.

**11. Models visible in the UI.** Two small pieces, both read-only and showing only model names (not secrets):
- A header badge fed by `GET /api/models`, which returns the models the server would use now (every model in use by job, defaults filled in). It tells the user what will answer before they send anything.
- A per-reply caption fed by a `data-models` part the chat route writes at the start of each response. It is saved with the message like the other data parts, so it shows the models that actually produced that reply even if the configuration changes later; older saved messages have no caption.
`modelLabel(id)` turns an ID into a friendly name (for example "Claude Opus 5.5") and falls back to the raw ID for an unknown model. The UI never offers a way to change the model. Alternative: embed the model in the page at build time (rejected: it would go stale when the environment changes without a rebuild and would not show per-reply truth).

## Risks / Trade-offs

- [Serverless may freeze before a log write finishes] -> stdout lines are written synchronously on completion; file logging is documented as for local and scripted runs.
- [Scripted numbers may not match real traffic] -> the README states they come from a fixed scenario and gives the date, models and run counts.
- [Smaller models may fail structured output] -> the "no result" rate is a reported column and the extraction step already treats it as general conversation.
- [Prices change] -> every report prints the price table's date; the table is one file to update.
- [Run-to-run variance] -> each case runs several times per model and the run count is reported.
- [Model names reveal configuration] -> acceptable: they are not secret, and showing them is the point; nothing else about the setup is exposed.
- [Fewer than 25 held-out cases] -> the report shows counts next to percentages so small samples are visible.

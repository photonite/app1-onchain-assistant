# Tasks

## 1. Model selection from the environment

- [x] 1.1 Add `lib/models.ts` with `modelFor(kind)` reading `MODEL_ID` (default the current model) and optional `EXTRACT_MODEL_ID`; make the sampling-parameter rule in `lib/config.ts` depend on the resolved model. Verify: new `tests/models.test.ts` covers default, global override, extraction override, ignoring request input, and temperature omitted only for models that reject it.
- [x] 1.2 Replace every use of the hard-coded model constant (chat route, `extract-intent`, `title`, `suggest`) with `modelFor(kind)`. Verify: `npx tsc --noEmit` is clean, no remaining references to the old constant (`grep`), and `yarn test` passes.
- [x] 1.3 Document `MODEL_ID` and `EXTRACT_MODEL_ID` in `.env.example` and the README environment section. Verify: both variables appear in each file.

## 2. Price table and cost

- [x] 2.1 Add `lib/pricing.ts` with a dated, sourced price table for the default model and the models to compare (prices taken from the official price list, not from memory) and `costOf(model, usage)` returning dollars or `null`. Verify: `tests/pricing.test.ts` covers input/output/cache-read/cache-write pricing, rounding, and `null` for an unknown model.

## 3. Call log

- [x] 3.1 Add `lib/usage-log.ts`: `USAGE_LOG` as file path, `stdout`, or off; one JSON line per call with the fields in the cost-reporting spec; best-effort writes that never throw; a tracking wrapper for `generateText` calls and callbacks for `streamText` (first chunk, finish, abort, error). Verify: `tests/usage-log.test.ts` covers line shape, off by default, write failure swallowed, status for error and abort, time to first token, and that no message text, address or hash can appear in a line.
- [x] 3.2 Prove the log is independent of the limiter. Verify: a test runs a tracked call with `USAGE_LIMITS=off` and still gets a line.

## 4. Instrument the app

- [x] 4.1 Track the extraction, reply, title and suggestion calls with their kind and the resolved model; keep `recordUsage` unchanged. Verify: `yarn test` passes and `npx tsc --noEmit` is clean; a test with a stubbed model checks that each kind writes one line.
- [x] 4.2 Make the browser send `conversationId` (and the first user message ID for titles) to the title and suggestion routes, and accept and validate IDs in all three routes (`[A-Za-z0-9_-]`, max 64 characters, else `unknown`); derive the turn ID from the latest user message. Verify: `tests/ids.test.ts` covers valid, oversized, malformed and missing IDs.
- [x] 4.3 Write one `turn` summary line from the chat route with `extractMs`, `lookupMs`, `ttftMs` and `totalMs`. Verify: a test with a stubbed pipeline checks the four fields are present and non-negative.

- [x] 4.4 Show the models in the UI: add `modelLabel(id)` to `lib/models.ts`; add `GET /api/models` returning every model in use by job (extraction, reply, title, suggestions), defaults filled in; have the chat route write a `data-models` part at the start of each response (add it to `ChatMessage`); show a header badge and a per-reply caption, with nothing shown for older saved messages. Verify: `tests/models-ui.test.ts` covers labels (known, unknown fallback), the route's response shape, and the part's contents; `npx tsc --noEmit` is clean.
- [x] 4.5 Document the visible model names in the README, and add the badge and caption to the THREAT_MODEL note that the model is server-set and user-visible. Verify: both files mention it.

## 5. Report library

- [x] 5.1 Add `scripts/lib/` pure functions: parse JSONL, percentiles, group by turn and conversation, per-kind table, worst-case spend per visitor, model comparison with the decision rule, Markdown rendering with date, models and run counts, README marker replacement, and the "nothing measured yet" text. Verify: `tests/report.test.ts` covers each function, including empty input, unknown-cost rows being flagged, the rule choosing and refusing correctly, and marker replacement being idempotent.

## 6. Scripts

- [x] 6.1 Add `tsx` as a dev dependency and the `scenario`, `compare` and `report` scripts to `package.json`. Verify: `yarn report` on an empty `reports/` directory writes the "nothing measured yet" section without error.
- [x] 6.2 Add `scripts/scenario.ts` (fixed 5-6 turn conversation through the real route handlers, parsing the UI message stream) with the `--yes` spend guard. Verify: a test parses a recorded sample stream into messages; running without `--yes` prints the call count and exits without any model call.
- [x] 6.3 Add `scripts/compare-models.ts` (all evaluation cases per model, several runs each, with the same `--yes` guard) writing `reports/model-comparison.json`. Verify: a test runs it with a stubbed extractor and checks the output shape and the guard.

## 6b. Documentation and specs

- [x] 6.4 Add the marked report sections and a "Cost and performance" explanation to the README (how to measure: `yarn scenario --yes`, `yarn compare --yes`, `yarn report`; what the tables mean; that measuring spends money), update the THREAT_MODEL and SECURITY notes on logging (no content in logs, model not selectable by users), the PR template, and sync the `cost-reporting` and `intent-evaluation` specs into `openspec/specs/`. Verify: `openspec validate --specs` passes, the README renders the "nothing measured yet" text, and `yarn test`, `npx tsc --noEmit` and `yarn lint` are clean.

## Workflow follow-up

- Run `yarn scenario --yes` and `yarn compare --yes` yourself when you are ready to spend; then `yarn report`.
- Archive the change after the measured numbers are in the README.

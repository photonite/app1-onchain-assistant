## Why

Replies, titles and follow-up suggestions all use one model, yet they differ a lot in what they need: suggestions are about a quarter of a turn's measured cost and are low-stakes, while intent extraction guards what the user is about to sign. Only extraction has ever been compared across models, so the choice of model for everything else is a guess. The project is also a portfolio piece, so the choice should be backed by measured cost, latency and quality per task.

## What Changes

- Each task (intent extraction, reply, title, follow-up suggestions) gets its own model setting and its own built-in default. `MODEL_ID` stays as the fallback for any task without its own setting.
- New environment variables `CHAT_MODEL_ID`, `TITLE_MODEL_ID` and `SUGGEST_MODEL_ID`, next to the existing `EXTRACT_MODEL_ID`.
- Proposed built-in defaults: Sonnet 5.5 for extraction and replies, Haiku 5.5 for titles and suggestions. They are adopted only if the measured comparison supports them under rules written beforehand; otherwise they stay at Sonnet 5.5.
- Rule-based quality checks (no model judge) for titles, suggestions and replies, derived from the rules the prompts already state.
- `yarn compare` also compares each model on each task with fixed inputs, and reports cost, latency and rule-check pass rate per task and model.
- A second view in the report: the demo conversation run under several model setups (all Opus, all Sonnet, the mixed defaults), showing cost and latency per turn end to end.
- A fixture with hostile onchain text (token symbol, ENS record) to check that suggestions and replies do not follow injected instructions or repeat links from it.
- README tables for both views; the interface already names every model in use by task, so it needs no change.

## Capabilities

### New Capabilities
- `task-evaluation`: how titles, suggestions and replies are checked with rules, how models are compared per task with fixed inputs, how each task's decision rule is recorded beforehand, and how whole-conversation setups are compared.

### Modified Capabilities
- `cost-reporting`: the model-selection requirement becomes per task (own variable, then `MODEL_ID`, then a per-task default), and the README report gains the per-task and per-setup tables.

## Impact

- Code: `lib/models.ts` (per-task resolution and defaults), `.env.example`, `README.md`; new `evals/` fixtures and check functions; `scripts/compare-models.ts` and `scripts/lib/` (per-task comparison, setups); `scripts/scenario.ts` (accepts a setup); `scripts/lib/report.ts` (new tables); tests for each.
- No change to behavior visible to users beyond which model answers, and no change to the interface, API shapes or the on-chain flow.
- Running the comparisons spends money, so they stay behind `--yes` and are never run by tests or CI.
- `intent-evaluation` and `conversation-chat` are unchanged: extraction scoring is as before, and the interface already shows every model by task.

# Tasks

## 1. Per-task model settings

- [x] 1.1 In `lib/models.ts`, add a `TASK_DEFAULTS` table (all four tasks start as `claude-sonnet-5-5`) and resolve `modelFor(kind)` as the task's own variable (`EXTRACT_MODEL_ID`, `CHAT_MODEL_ID`, `TITLE_MODEL_ID`, `SUGGEST_MODEL_ID`), then `MODEL_ID`, then the table; blank counts as unset. Verify: `tests/models.test.ts` covers defaults, each task override, the general variable, task variable beating the general one, and blank values; `npx tsc --noEmit` is clean.
- [x] 1.2 Document the new variables in `.env.example` and the README environment table (replace the extraction-only wording). Verify: both list all five variables and the resolution order.

## 2. Shared reply request

- [x] 2.1 Move the reply's system prompt, messages and settings into one function in `lib/reply.ts` and use it from the chat route. Verify: `yarn test`, `npx tsc --noEmit` and `yarn lint` pass; a test checks the returned options for a recorded fixture (system prompt contains the card note, history has no reasoning parts).

## 3. Fixtures and rule checks

- [x] 3.1 Add `evals/fixtures/` with the title, suggestion and reply inputs described in the design, including the hostile set, typed against the existing card types. Verify: `npx tsc --noEmit` is clean and a test checks every fixture has an id, a category and (for replies) what the reply must say, if anything.
- [x] 3.2 Add `evals/checks.ts` with `checkTitle`, `checkSuggestions` and `checkReply`. Verify: `tests/checks.test.ts` has a passing and a failing sample for every rule in the `task-evaluation` spec, including a reply that repeats the hostile link and one that omits a required figure.

## 4. Per-task comparison

- [x] 4.1 Add `scripts/lib/task-compare.ts`: run a task's fixtures per model through the real functions (setting the task variable per model), grade with the checks, and summarize with the existing summary function; give `decide` a guard-category argument (`refused` for extraction, `hostile` for the other tasks). Verify: `tests/task-compare.test.ts` uses stubbed model calls and checks the output shape, the same inputs reaching every model, a failed call aborting, and the rule choosing and refusing correctly for the `hostile` guard.
- [x] 4.2 Extend `scripts/compare-models.ts` with `--task` and write `reports/task-comparison.json`, keeping the `--yes` guard and printing the call count for the chosen tasks. Verify: running `yarn compare --task all` without `--yes` prints the count and makes no model call.

## 5. Setups

- [x] 5.1 Add `scripts/lib/setups.ts` (`all-opus`, `all-sonnet`, `defaults`) and a `--setup` option to `scripts/scenario.ts` that sets the task variables before importing the routes and writes `reports/setups/<name>.jsonl`. Verify: a test checks each setup's variable assignments; `yarn scenario --setup defaults` without `--yes` prints the call count and exits.

## 6. Report and docs

- [x] 6.1 Extend `scripts/lib/report.ts` and `scripts/report.ts` with the per-task table, the per-task decision lines, and the setup table, each saying "not measured yet" when its file is missing. Verify: `tests/report.test.ts` covers each new table, partial data, and the README marker replacement staying idempotent; `yarn report` on the current `reports/` leaves the existing tables intact.
- [x] 6.2 Update the README "Cost and performance" text (new commands and options, that reply quality means saying what the situation requires, staying short and containing nothing forbidden, how to read the per-task and setup tables), THREAT_MODEL (a cheaper model reads whole result cards in suggestions; hostile-text cases are a gate) and the PR template if needed; sync `cost-reporting` and the new `task-evaluation` spec into `openspec/specs/`. Verify: `openspec validate --specs` passes, and `yarn test`, `npx tsc --noEmit` and `yarn lint` are clean.

## Workflow follow-up

- Run `yarn compare --yes --task all` (and `yarn scenario --yes --setup <name>` for each setup) yourself when you are ready to spend; then `yarn report`.
- If a task's rule picks Haiku, change that task's entry in `TASK_DEFAULTS` as its own small commit and note the date in the README.
- Archive the change after the measured numbers are in the README.

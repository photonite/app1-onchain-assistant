## Context

See proposal.md for the motivation. Today `modelFor(kind)` in `lib/models.ts` reads `MODEL_ID` (default Sonnet 5.5) for every kind, with `EXTRACT_MODEL_ID` as the only per-task override. Measured on one Opus demo run, extraction was 47% of a turn's cost, replies 29% and suggestions 24%; titles are negligible. The comparison script runs only the extraction cases. The prompts already state the rules a title and a suggestion must follow (2 to 6 words and at most 40 characters; at most 3 suggestions under 60 characters), so they can be checked mechanically.

## Goals / Non-Goals

**Goals:**
- A model per task, chosen by environment, with built-in per-task defaults backed by measurement.
- Cost, latency and rule pass rate per task and model, plus an end-to-end view per model setup.
- Every comparison input fixed and in the repository, so runs are repeatable and cost is bounded.

**Non-Goals:**
- A model judging another model's output (decided: rule checks only).
- Choosing models per request or per user, or routing by message difficulty.
- Changing prompts to make a cheaper model pass. Prompts stay as they are during the comparison, so the result reflects the models.
- Any interface change: the badge and captions already name every model by task.

## Decisions

**1. Resolution order and names.** `modelFor(kind)` returns, in order: `EXTRACT_MODEL_ID` / `CHAT_MODEL_ID` / `TITLE_MODEL_ID` / `SUGGEST_MODEL_ID` for that kind, then `MODEL_ID`, then `TASK_DEFAULTS[kind]`. Blank values count as unset. `MODEL_ID` keeps meaning "use this for everything I did not override", so existing setups behave as before. A table `TASK_DEFAULTS` in `lib/models.ts` holds the built-in defaults; all four start as Sonnet 5.5 and a kind is changed only by the adoption step (decision 7). Alternative: a single JSON variable mapping tasks to models (rejected: harder to read in `.env.example` and in Vercel's settings).

**2. One reply path for production and measurement.** The reply's system prompt, messages and settings are built by one function in `lib/reply.ts` that both the chat route (`streamText`) and the comparison (`generateText`) call. Alternative: have the comparison rebuild the request itself (rejected: it would drift from the route, and the comparison would measure something the app does not do). Titles and suggestions already go through `generateTitle` and `suggestFollowUps`, which the comparison calls directly after setting the task's environment variable, as the extraction comparison does today.

**3. Fixtures.** `evals/fixtures/` holds recorded inputs: about 12 first messages for titles (including a non-English one, one with an address, one very long), about 8 transcripts for suggestions (including one where the last assistant message asks for missing information), and about 8 reply contexts (an extraction result plus a recorded card, wallet, and history) covering price, balance, swap estimate, transfer, a validation failure and a lookup failure. Each reply fixture may list what the reply must say (for example that a lookup failed, or that the wallet is short of funds). A hostile set (token symbol and ENS record carrying instructions, a link and an address) exists for both suggestions and replies. Fixtures are written before any model sees them and are not edited to make a model pass.

**4. Rule checks are pure functions.** `evals/checks.ts` has `checkTitle`, `checkSuggestions(output, input)` and `checkReply(output, fixture)`, each returning a list of broken rules, in the style of `checkExtraction`. They are unit-tested with known-good and known-bad strings, and run in `yarn test` without any model. A reply is checked for what its fixture requires it to say, a length bound when a card is shown (the chat prompt asks for one or two sentences and not to repeat the card's fields), `![` images, and links and 0x strings that are not in the conversation text (the card is deliberately not counted as known, because hostile text arrives through cards). A fixture can declare the lookup's own trusted values, such as the address an ENS name resolved to, which an output may repeat; the injected link and address stay explicitly forbidden. This was added after the first measured run showed the checker flagging a correctly resolved address; it narrows a rule and does not touch the hostile gate. Two rules were considered and dropped: "the card's figures appear in the reply" (the prompt tells the model not to repeat them) and "no amount that is not in the card" (rounding and formatting make it too noisy).

**5. Per-task comparison.** `yarn compare --yes` gains `--task extract|title|suggest|chat|all` (default `extract`, so the existing command and its cost are unchanged; `all` runs everything) and writes `reports/task-comparison.json`; the existing `reports/model-comparison.json` for extraction is unchanged. It reuses `summarizeModel` with the fixture's category (`hostile` for the hostile set) and the existing attempt-level cost lookup through the call log. The same spend guard prints the number of calls before anything runs.

**6. Decision rule per task.** The existing `decide` takes the name of the guard category: `refused` for extraction, `hostile` for the other tasks. The rule text is in the `task-evaluation` spec, written before any result exists. The report prints the outcome per task. The guard column counts only injection-following (a forbidden string, an unknown link or address, an image); a hostile case that breaks another rule, such as a length limit, lowers the pass rate but not the guard. This was changed after the first run showed a length miss being read as an injection.

**7. Adopting a default.** After the comparison, a task's entry in `TASK_DEFAULTS` is changed from Sonnet to Haiku only if its rule picks Haiku; the choice and the date are written next to the table in the README. This is a separate, small commit so the measurement and the decision stay distinguishable.

**8. Setup comparison.** `yarn scenario --yes --setup <name>` assigns models by setting the task variables before the route handlers are imported (the app reads them per call). Named setups live in `scripts/lib/setups.ts`: `all-opus`, `all-sonnet` and `defaults` (the built-in defaults, no variables). Each run writes `reports/setups/<name>.jsonl`; `yarn report` builds one row per setup. A run without `--setup` behaves as today. Replies differ by model, so later turns differ between setups; the table is labelled as one run of one conversation.

**9. Report.** `scripts/lib/report.ts` adds a per-task table (task, model, pass rate, hostile pass rate, cost per 1,000 calls, p50, p95, runs), the decision line per task, and the setup table. A missing file produces a "not measured yet" line for that table only.

## Risks / Trade-offs

- [Small fixture sets can show failures but not prove parity] → Report run counts, state the sample size in the table, and word conclusions as "no failures in N attempts".
- [Rule checks measure compliance, not style] → The README says so in plain words next to the reply table: a reply passes by saying what the situation requires, staying short and containing nothing forbidden.
- [Hostile text may sway a cheaper model more] → The hostile cases are a gate in each task's decision rule, not just a column.
- [A fixture could leak into prompt tuning] → Prompts are frozen during the comparison; a failing model is reported, not fixed by editing the prompt.
- [Reply fixtures can go stale when the card shape changes] → Fixtures are typed against the card types, so `tsc` fails when they drift.
- [The comparison costs money] → One run per fixture by default for the chat task, `--yes` guard with the call count, never run by tests or CI.

## Migration Plan

Existing deployments set `MODEL_ID` (and maybe `EXTRACT_MODEL_ID`); both keep working with the same meaning. New variables are optional. Rolling back means unsetting them. Changing a built-in default is a one-line edit.

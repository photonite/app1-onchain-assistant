# Proposal

## Why

The project is an experiment meant to be shown to others, and today it cannot say what a conversation costs, where a reply's time goes, or whether the most expensive model is needed. It only keeps one token total per caller, to cap abuse, and that total stops being kept when limits are off. Measured cost, latency and accuracy per model, with a method anyone can re-run, is evidence of engineering judgment that the README can carry.

## What Changes

- Model IDs come from server environment variables (`MODEL_ID`, optional `EXTRACT_MODEL_ID`) instead of one hard-coded constant; defaults are unchanged.
- Every model call writes one structured, text-free log line (kind, model, tokens by type, cost, latency, time to first token, status) when a log destination is configured. A per-turn line records stage timings. Lines carry a conversation ID and a turn ID.
- The chat shows which models are in use: a badge in the header, and under each reply the models that produced it.
- A dated price table turns tokens into dollars; an unlisted model is logged with unknown cost, never a guess.
- The browser sends its conversation ID to the title and suggestion routes, so all of a turn's calls can be grouped.
- A scripted demo conversation and a model-comparison run produce the data; a report command turns it into Markdown tables and updates marked sections of the README.
- The comparison reports accuracy as well as cost and latency per model, judged by a decision rule that is written down before the run.
- README, `.env.example`, SECURITY/THREAT_MODEL notes and the relevant specs are updated.

## Capabilities

### New Capabilities
- `cost-reporting`: model selection by environment, per-call and per-turn usage logging with cost and latency, conversation-level grouping, and the reproducible README report (including worst-case spend per visitor).

### Modified Capabilities
- `conversation-chat`: the user can see which model answers (header badge) and which models produced each reply.
- `intent-evaluation`: adds the model comparison (accuracy, cost, latency per model on the same cases) and its pre-declared decision rule.

## Impact

- Code: `lib/config.ts` and every call site that uses the model constant (chat, extraction, title, suggestions), the chat, title and suggestions routes, `lib/titles.ts`, `lib/chat-registry.ts`; new `lib/models.ts`, `lib/pricing.ts`, `lib/usage-log.ts`; a small `/api/models` route, a header badge and a per-reply caption in the UI; new `scripts/` and `reports/`.
- Dependencies: `tsx` (dev) to run the scripts.
- Docs: README (report sections, env variables), `.env.example`, THREAT_MODEL.md, PR template.
- Cost to run: the scripted conversation and model comparison make real model calls; they are run on demand by the maintainer, never by tests or CI.

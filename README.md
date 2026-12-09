# Onchain Assistant

An AI assistant that helps people carry out everyday web3 tasks — checking balances, sending tokens, swapping, wrapping, looking up ENS names, tracking transactions — through a chat interface, safely and without needing to be an expert.

> **Disclaimer:** Personal, experimental project — not audited and not for production or real funds. See [DISCLAIMER.md](DISCLAIMER.md).

## Why

Doing things onchain is still error-prone. Users juggle block explorers, token lists, DEX UIs and wallet pop-ups, and a single mistyped address or blind approval can cost real money. Onchain Assistant puts a conversational layer on top, with one rule: **the AI helps you decide, your wallet decides what is signed.**

- **Ask in plain language.** "What's my USDC balance?", "Swap 0.1 ETH to USDC on Base", "Who owns vitalik.eth?"
- **Live data, not guesses.** Answers come from onchain queries (viem), not from the model's memory.
- **Validated before anything happens.** Addresses, tokens, chains and amounts are checked before any query or transaction card is produced; missing or ambiguous input triggers a clarifying question.
- **Transparent actions.** Transactions are shown as structured cards (from/to, amounts, fees, risk flags) that can be **simulated** first. Nothing is sent without an explicit click and wallet confirmation.
- **Follow-through.** Results show balance changes and every transaction hash (e.g. approve + swap), and executed cards can never be re-run.

## Features

- Chat with streaming replies (Claude via the Vercel AI SDK), stop/retry/edit/copy, follow-up suggestions
- Structured intent extraction (Zod-validated) before every answer
- Balances, prices (Chainlink), token info, transaction lookup, ENS resolve / reverse lookup
- Transfers, Uniswap V3 swaps, wrap/unwrap (e.g. POL ⇄ WPOL), chain switching
- 10 popular chains, curated testnets (Sepolia, Base/Optimism/Arbitrum Sepolia, Polygon Amoy), plus any other chain the user names; popular tokens plus any token by address
- Transaction simulation, post-execution balance changes, transaction tracker panel
- Wallet connection (wagmi) with connected chain shown in the header
- Conversation history stored in the browser, AI-generated titles, light/dark theme
- The model in use is shown in the header and under each reply (set by the server, not selectable by the user)

## Getting started

Requirements: Node.js `^22.13.0` or `>=24`, Yarn 4 (via Corepack), and an [Anthropic API key](https://console.anthropic.com/).

```bash
corepack enable
yarn install
cp .env.example .env.local   # then set ANTHROPIC_API_KEY
yarn dev
```

Open <http://localhost:3000>.

| Script       | Purpose                    |
| ------------ | -------------------------- |
| `yarn dev`   | Development server         |
| `yarn build` | Production build           |
| `yarn start` | Serve the production build |
| `yarn lint`  | ESLint                     |

### Environment variables

| Name                                                  | Required | Description                                                                                                                                                           |
| ----------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`                                   | yes      | Claude API key. Server-side only; never exposed to the browser.                                                                                                       |
| `FREE_REQUESTS_PER_DAY`                               | no       | Chat requests allowed per IP address and per wallet each 24 hours (default 15).                                                                                       |
| `FREE_TOKENS_PER_DAY`                                 | no       | Model tokens allowed per IP address and per wallet each 24 hours (default 100000).                                                                                    |
| `USAGE_LIMITS`                                        | no       | Set to `off` to disable the free-tier limits.                                                                                                                         |
| `MODEL_ID`                                            | no       | Model used for every call (default `claude-sonnet-5-5`). Read from the server environment only: nothing in a request can choose it. |
| `EXTRACT_MODEL_ID`                                    | no       | Model for intent extraction only. It runs on every message, so a smaller model can save most of the cost. Defaults to `MODEL_ID`. |
| `USAGE_LOG`                                           | no       | Per-call cost and latency log: a file path, or `stdout`. Off when unset. Never contains message text, addresses or hashes. |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | no       | Shared store for usage counters (also read from `KV_REST_API_URL` / `KV_REST_API_TOKEN`). Recommended on Vercel; without it counters are kept in memory per instance. |

### Free-tier limits

So people can try the app without costing much, each IP address and each connected wallet gets a daily allowance of chat requests and model tokens (counted with [`@upstash/ratelimit`](https://github.com/upstash/ratelimit-js) in fixed UTC-day windows; a rolling 24 hours when running without Redis). When either is used up, the chat explains that the allowance resets later. The wallet address is sent by the browser without a signature, so the IP limit is the real backstop.

### Deploying to Vercel

The repo includes [vercel.json](vercel.json). Import the project, leave Root Directory as the repo root, add `ANTHROPIC_API_KEY` under Environment Variables, and deploy.

## Testing

- `yarn test` runs the fast, offline checks (intent schema and grounding, input validation, swap/transfer/wrap transaction builders, case-table sanity). It runs on every push and pull request.
- `yarn eval` runs 81 example requests (clear, ambiguous, multi-step, should-refuse) against the real model and passes when at least 90% are understood correctly. It calls the Anthropic API, so run it before a release, not on every change. Options: `EVAL_THRESHOLD`, `EVAL_RUNS` (repeat each case), `EVAL_FILTER` (case id contains). The cases live in `evals/cases.ts`; an API failure (e.g. no credits) aborts the run instead of counting as a miss.

### Intent accuracy

Latest `yarn eval` (2026-12-09, `claude-opus-5-5`, 81 requests): **100% correct**.

| Kind                              | Correct |
| --------------------------------- | ------- |
| Clear requests                    | 27/27   |
| Ambiguous (should ask a question) | 19/19   |
| Multi-step (e.g. approve + swap)  | 16/16   |
| Should be refused                 | 19/19   |

## Cost and performance

Every model call can be logged (`USAGE_LOG`) with its model, token counts by type, cost, latency and time to first token, grouped by conversation and turn. Lines hold ids, counts and timings only: never message text, addresses or hashes. Costs come from a dated price table in [lib/pricing.ts](lib/pricing.ts); a model missing from it is reported as "unpriced", never guessed.

The tables below are produced by scripts, not typed in. Measuring makes real model calls and costs money, so it only runs when you ask (`--yes`); tests and CI never do.

```bash
yarn scenario --yes   # fixed 6-turn demo conversation -> reports/usage.jsonl
yarn compare --yes    # evaluation cases per model (accuracy, cost, latency) -> reports/model-comparison.json
yarn report           # rewrite the tables below from those files (no model calls)
```

`yarn compare` accepts `--models a,b,c` and `--runs N` (default: Opus 5.5, Sonnet 5.5 and Haiku 5.5, 3 runs per case). The model to use is chosen by a rule written beforehand: the cheapest model within 2 points of the best overall accuracy and not lower on refused requests.

<!-- report:start -->

### Cost and latency per call

Measured 2026-12-09 on `claude-opus-5-5`: 19 calls, 1 conversation. Prices as of 2026-11-03.

| Call | Calls | Mean cost | Mean input tokens | Mean output tokens | p50 | p95 |
|---|---|---|---|---|---|---|
| Intent extraction | 6 | $0.0157 | 3212 | 144 | 1338 ms | 3789 ms |
| Reply | 6 | $0.0099 | 1346 | 227 | 2000 ms | 6690 ms |
| Title | 1 | $0.0008 | 144 | 9 | 869 ms | 869 ms |
| Follow-up suggestions | 6 | $0.0079 | 1661 | 65 | 1779 ms | 1887 ms |

### Where a turn's time goes

6 turns.

| Stage | p50 | p95 |
|---|---|---|
| Intent extraction | 1344 ms | 3790 ms |
| Validation + on-chain lookup | 789 ms | 983 ms |
| Time to first token (from request) | 2186 ms | 4619 ms |
| Total turn | 4872 ms | 7850 ms |

### Cost per conversation

| Conversations | Mean turn cost | Mean conversation cost |
|---|---|---|
| 1 | $0.0337 | $0.2023 |

### Worst case per visitor per day

Free-tier limits: 15 requests and 100,000 tokens.

| Bound | Cost | How it is computed |
|---|---|---|
| Upper bound | $2.00 | token cap, every token billed at the output rate |
| Expected | $0.51 | request cap × measured mean turn cost |

### Model comparison (intent extraction)

Measured 2026-12-09: same cases for each model, 1 run per case.

| Model | Accuracy | Tuned | Held-out | Refused | No result | Cost / 1,000 turns | p50 | p95 |
|---|---|---|---|---|---|---|---|---|
| `claude-opus-5-5` | 100.0% | 100.0% | 100.0% | 100.0% | 0.0% | $15.26 | 1626 ms | 3069 ms |
| `claude-sonnet-5-5` | 100.0% | 100.0% | 100.0% | 100.0% | 0.0% | $7.52 | 1280 ms | 2269 ms |
| `claude-haiku-5-5` | 90.1% | 91.1% | 88.0% | 94.7% | 0.0% | $0.37 | 1002 ms | 1297 ms |

Decision rule (written before the results): the cheapest model within 2 points of the best overall accuracy and not lower on refused requests. Qualifying: `claude-opus-5-5`, `claude-sonnet-5-5`. Cheapest: `claude-sonnet-5-5`.

<!-- report:end -->

## Architecture

```
Browser (React, wagmi)                         Server (Next.js route handlers)
┌──────────────────────────┐   POST /api/chat  ┌───────────────────────────────────┐
│ components/chat.tsx      │ ────────────────► │ 1. extract intent (Zod)           │
│  useChat + Chat registry │                   │ 2. fill from wallet/chain context │
│ cards.tsx, tx-panel.tsx  │ ◄──────────────── │ 3. validate (lib/onchain/validate)│
│ localStorage history     │  UI message stream│ 4. query chain via viem           │
│                          │  (data-onchain    │ 5. stream Claude reply            │
│ Wallet (EIP-1193)        │   cards + text)   └───────────────┬───────────────────┘
│  sign & send, simulate   │                                   │
└──────────────────────────┘                          RPC / ENS / Chainlink / Uniswap
```

Key points:

- **Pipeline** — [app/api/chat/route.ts](app/api/chat/route.ts) runs extraction → clarification → validation → onchain query → streamed answer. Prompts live in [lib/prompts.ts](lib/prompts.ts), model settings in [lib/config.ts](lib/config.ts).
- **Onchain layer** — [lib/onchain/](lib/onchain) holds the chain/token registry, queries, swap (Uniswap V3 QuoterV2/SwapRouter02), wrap, and ENS logic.
- **Signing stays client-side** — [lib/wallet.ts](lib/wallet.ts) sends transactions through the user's wallet provider; the server never holds keys or signs.
- **Persistence** — conversations, execution records and the tx tracker live in `localStorage`; there is no database.
- **Other routes** — `/api/extract`, `/api/suggestions`, `/api/title`, `/api/chain`.
- **Specs** — behavior is documented under [openspec/specs/](openspec/specs) (OpenSpec).

## Tech stack and dependencies

| Area          | Libraries                                                                |
| ------------- | ------------------------------------------------------------------------ |
| Framework     | Next.js 16 (App Router, Turbopack), React 19, TypeScript                 |
| AI            | Vercel AI SDK (`ai`, `@ai-sdk/react`), `@ai-sdk/anthropic`, Zod          |
| Web3          | viem, wagmi, TanStack Query                                              |
| Rate limiting | @upstash/ratelimit, @upstash/redis                                       |
| UI            | Tailwind CSS 4, Radix Tooltip, lucide-react, react-markdown + remark-gfm |

## Security

Read [SECURITY.md](SECURITY.md) for the security model and how to report vulnerabilities. In short: this software is provided as-is, always verify transaction details in your wallet, and never share seed phrases or private keys with the assistant.

## Contributing

Open an [issue](.github/ISSUE_TEMPLATE) or a pull request using the provided templates. Run `yarn lint` and `yarn build` before submitting.

## License

[MIT](LICENSE) © 2026 Alaa Saleh

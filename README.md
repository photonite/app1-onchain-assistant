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

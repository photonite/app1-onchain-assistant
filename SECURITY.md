# Security Policy

> This is an experimental, unaudited personal project not meant for real funds. See [DISCLAIMER.md](DISCLAIMER.md).

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report privately via GitHub's
[private vulnerability reporting](https://github.com/photonite/app1-onchain-assistant/security/advisories/new)
(Security tab → "Report a vulnerability"). Include steps to reproduce, affected versions or commits, and the potential impact.

You can expect an acknowledgement within a few days. Fixes are coordinated with the reporter before public disclosure.

## Supported versions

Only the latest commit on `main` is supported.

## Security model

A fuller analysis (prompt injection through onchain data, look-alike tokens and addresses, approvals, swap limits, chain mismatch, custom chains, and open gaps) is in [THREAT_MODEL.md](THREAT_MODEL.md).

- **No custody.** The app never sees private keys or seed phrases. All transactions are signed in the user's wallet; the server only prepares data.
- **Human in the loop.** The AI cannot send transactions. Every action requires an explicit click and wallet confirmation, and executed cards cannot be re-run.
- **Validation first.** Addresses, tokens, chains and amounts are validated before queries or transaction cards are produced.
- **Server-side secrets.** `ANTHROPIC_API_KEY` is only read in route handlers. Never commit `.env.local`.
- **Browser storage.** Conversations and transaction history are stored in `localStorage` in plain text on the user's device.

## Known limitations

- API routes are unauthenticated. Usage is capped per IP address and per wallet (see "Free-tier limits" in the README), but the wallet address is claimed by the browser and not signed, so it can be spoofed, and IPs can be rotated. Without a shared store (`UPSTASH_REDIS_REST_URL`) the counters are per serverless instance and only best-effort. Set a spending limit on your Anthropic account as the final backstop.
- Each task's model is chosen by the server (`MODEL_ID` or the per-task `EXTRACT_MODEL_ID`, `CHAT_MODEL_ID`, `TITLE_MODEL_ID`, `SUGGEST_MODEL_ID`); a request cannot select one. The optional usage log (`USAGE_LOG`) records ids, token counts, cost and timings only, never message text, addresses, transaction hashes or keys; conversation ids come from the browser and are accepted only as short plain strings.
- LLM output can be wrong. Treat amounts, recipients and contract addresses in the assistant's text as unverified and confirm them in your wallet.
- Token and contract data comes from third-party sources (token lists, RPC providers) that may be inaccurate or malicious; risk flags are best-effort, not guarantees.
- Swap/simulation results are estimates; on-chain conditions can change before inclusion.

## Safe usage

Never paste seed phrases or private keys into the chat. Use a dedicated wallet with limited funds when testing, and check the network, recipient and amount in your wallet prompt before approving.

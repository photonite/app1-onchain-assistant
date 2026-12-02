# Proposal

## Why

The Onchain Assistant has grown from a basic chat page into an app that looks up on-chain data, resolves ENS names, and prepares, simulates and executes transfers, swaps and wraps through the user's wallet. None of that behavior is written down, so future changes have no agreed baseline to modify, and the safety rules around money-moving actions live only in the code. Capturing what the app does today as specs makes later changes reviewable as deltas.

## What Changes

- Add baseline specs describing the app's **current, observed behavior**, derived by reading the whole codebase.
- No code changes and no behavior changes: this change only adds `openspec/specs/` content once synced.
- Where the code has known limits (for example swaps by "receive" amount are not supported), the specs state them as requirements of today's behavior, not as goals.

## Capabilities

### New Capabilities
- `conversation-chat`: streaming chat, stop/retry/copy/edit, follow-up suggestions, typing indicator, formatted replies and friendly errors.
- `conversation-history`: browser-local saved conversations, the history panel, AI titles, confirmed deletion, background replies.
- `request-understanding`: turning a message into a validated request: intent extraction, clarifying questions, validation before any lookup, connected-wallet defaults.
- `onchain-data-lookups`: balances, transaction status, token prices, supported chains and token resolution.
- `ens-lookups`: ENS name to address and address to name lookups, and names accepted in place of addresses.
- `token-transfers`: preparing native and ERC-20 transfers with recipient risk flags.
- `token-swaps`: live Uniswap V3 swap quotes, price impact, slippage protection and risk flags.
- `native-token-wrapping`: 1:1 wrap and unwrap of a chain's native coin.
- `network-switching`: switching the wallet's network from chat or from the wallet menu, including adding unknown chains.
- `wallet-connection`: connecting a browser wallet, showing the connected account and network, and sharing the wallet with the assistant.
- `transaction-execution`: the lifecycle of executing a card's action: confirmation, locking, retries, multiple transactions, results and what the assistant remembers.
- `transaction-simulation`: dry-running a card's transaction without sending it.
- `transaction-tracking`: tracking pending transactions, the transactions panel and completion notifications.
- `result-card-presentation`: shared presentation of cards: address and hash chips, explorer links, token icons and risk flags.
- `theme-and-layout`: light and dark themes and the responsive layout.

### Modified Capabilities
<!-- None: no specs exist yet. -->

## Impact

- **Code:** none. This change is documentation of existing behavior.
- **Specs:** adds 15 capability specs under `openspec/specs/` after sync or archive.
- **Process:** future behavior changes should be proposed as deltas against these specs.

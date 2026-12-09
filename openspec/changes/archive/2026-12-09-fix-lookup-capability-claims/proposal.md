## Why

Asked "my address" with a wallet connected, the assistant replied with the address and then said it had no balance lookup result and could not tell what the wallet holds, although the app can look up balances. A user reads that as "this app cannot check balances". The cause is in the reply prompt: its list of what the app can do omits balance, transaction-status and token-info lookups, and it says to report "couldn't fetch it" whenever no lookup result is provided. When no lookup ran for a message, the model therefore denies an ability instead of offering the lookup.

## What Changes

- The reply prompt lists the lookups the app supports (balances of any address or ENS name on any chain, transaction status by hash, token info) next to the cards it already lists.
- The reply prompt separates "a lookup failed" (say so, as today) from "no lookup ran for this message" (offer the lookup, never claim the app cannot do it). It states that balance lookups work for any address or ENS name, the user's own connected wallet or anyone else's, on any chain.
- Two new reply fixtures, "my address" with a connected wallet and no lookup result, and a pasted address that is not the connected wallet's, and a rule check that fails a reply claiming it cannot look up a balance, so the reply comparison covers this wording.
- No change to what the app looks up, to extraction, to cards, or to the invariant that a reply never states data it was not given.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `conversation-chat`: "Replies never invent on-chain data" gains the rule that a reply does not deny an ability the app has, and offers the lookup when none ran.
- `task-evaluation`: the reply rules gain "does not claim the app cannot do something it supports".

## Impact

- Code: the reply prompt in `lib/prompts.ts`; `evals/fixtures/replies.ts` and `evals/checks.ts`; tests in `tests/checks.test.ts`.
- No API, interface or dependency change. The reply comparison table in the README will show 10 reply fixtures instead of 9 after it is next run, which spends money and is left to the user.
- Behavior risk: a reply may now offer a lookup more often. It still must not state any balance it was not given.

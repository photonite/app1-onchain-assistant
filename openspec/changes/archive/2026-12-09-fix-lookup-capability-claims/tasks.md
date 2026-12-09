# Tasks

## 1. Reply prompt

- [x] 1.1 In `lib/prompts.ts`, add balance lookups (any address or ENS name, the connected wallet's or anyone else's, on any chain), transaction status by hash and token info to the chat prompt's list of supported lookups, and add the rule that a missing lookup result usually means none ran, so the reply offers the lookup and never says it cannot do something the app supports. Keep the "say you couldn't fetch it" wording for real failures. Verify: `yarn test`, `npx tsc --noEmit` and `yarn lint` pass; a test checks the built system prompt mentions balances and transaction status.

## 2. Fixture and rule check

- [x] 2.1 Add an optional "must not say" pattern list to reply fixtures and to `checkReply`, and two long-form fixtures with no lookup result: "my-address-no-lookup" ("my address", connected wallet) and "pasted-address-no-lookup" (a pasted address that is not the connected wallet's). Their pattern matches a reply denying it can look up a balance, or implying lookups work only for the connected wallet. Verify: `tests/checks.test.ts` fails the exact wording from the report ("I don't have a balance lookup result for it right now, so I can't tell you what it holds"), "I'm unable to look up balances" and "I can only check your connected wallet", and passes "Want me to check its balance on Ethereum?" and "I can check the balance of this address or any other"; the fixture list test is updated.

## 3. Specs and docs

- [x] 3.1 Sync the `conversation-chat` and `task-evaluation` deltas into `openspec/specs/`, and note in the README's reply description that replies are also checked for not denying supported lookups. Verify: `openspec validate --specs` passes and `yarn test`, `npx tsc --noEmit` and `yarn lint` are clean.

## Workflow follow-up

- Optionally run `yarn compare --yes --task chat` (about $0.10 for all three models) to confirm the fix with a real model and refresh the reply table; it spends money, so it is your call.
- Archive the change after review.

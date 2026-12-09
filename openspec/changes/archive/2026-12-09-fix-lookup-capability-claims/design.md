## Context

See proposal.md for the problem. The reply prompt (`CHAT_SYSTEM_PROMPT` in `lib/prompts.ts`) tells the model it has no live data except the lookup results below, to say it couldn't fetch something when no result is provided, and lists the cards the app shows. That list covers transfers, swaps, wraps, prices, swap estimates, ENS lookups and network switches; it does not mention balance lookups, transaction-status lookups or token info. For a message with no lookup (such as "my address", where the connected wallet is already in the prompt), the model had no stated ability to check balances and so said it could not. Assumption, not verified: extraction returns "other" for "my address", so no lookup runs; the reproduction came from the user's report, not from a run.

## Goals / Non-Goals

**Goals:**
- A reply never claims the app cannot look something up that it can, and offers the lookup when none ran.
- The wording is covered by a reply fixture and a rule check, so the reply comparison catches a regression.

**Non-Goals:**
- Automatically running a balance lookup for "my address". That changes what the app does, not what it says, and would need its own spec change.
- Any change to extraction, cards or the "never state data you were not given" rule.
- Re-running the paid reply comparison as part of this change.

## Decisions

**1. Fix the prompt, in two places.** Add the supported lookups to the capability list, stated for any address or ENS name (the connected wallet's or anyone else's), not only the connected wallet, and add one rule next to "say you couldn't fetch it": a missing lookup result usually means none ran, so offer it rather than deny it. Alternative: only add the rule (rejected: the model still would not know what lookups exist, so an offer could name abilities it is unsure about).

**2. Keep "couldn't fetch" for real failures.** The existing behavior for a failed lookup is unchanged and still specified: the lookup-failed fixture requires it. The new wording distinguishes the two cases instead of weakening either.

**3. A rule check with a "must not say" pattern.** Reply fixtures gain an optional list of patterns the reply must not match, next to the existing "must say" list. The new fixtures' pattern matches a denial ("can't / unable / don't have ... balance / hold / look up"). It is a pattern on wording, so it can miss a differently worded denial and can in principle flag an innocent sentence; it is a regression guard, not proof of correctness. Alternative: an LLM judge (rejected earlier for the whole project; rule checks only).

**4. Two fixtures, both long-form.** One is "my address" with a connected wallet; the other is a pasted address that is not the connected wallet's, so a reply that offers lookups only for the connected wallet is also caught (its pattern also matches "only/just your connected wallet"). Neither has a card, so the "short next to a card" bound does not apply.

## Risks / Trade-offs

- [The reply may offer lookups too eagerly] → The rule says to offer only when the user would benefit; the fixtures still require no figures to be stated without a lookup.
- [The pattern is narrow] → Documented in the check; extend it when a new denial wording is reported.
- [The README's reply table will show 9 fixtures until it is re-run] → The next `yarn compare --task chat` refreshes it; this change does not spend money.

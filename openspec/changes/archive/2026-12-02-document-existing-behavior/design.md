# Design

## Context

The app is a Next.js application: a chat page backed by one server route that runs a pipeline (understand the message, validate it, run a live on-chain lookup, stream a card, then a short written reply), plus browser-side modules that keep conversations, tracked transactions and the user's wallet connection. There are no automated tests; behavior was verified by ad-hoc scripts against live chains and a stand-in wallet. See proposal.md for why baseline specs are wanted.

## Goals / Non-Goals

**Goals:**
- Describe observable behavior in terms users and testers can check, one capability per cohesive behavior area.
- Make the safety rules around money-moving actions explicit and testable (wallet confirmation, the post-send lock, validation before lookups, simulation never sends).

**Non-Goals:**
- Specifying internals (module layout, libraries, prompts). Implementation can change without changing these specs.
- Specifying features the app lacks. Known gaps are listed under Risks, not written as requirements.
- Changing any behavior or adding tests in this change.

## Decisions

**Fifteen capabilities with a flat layout.** Each maps to something a user can name (chat, history, swaps, wraps, ENS...) so a future change touches one or two specs rather than a catch-all. A flat `specs/<name>/` layout was used since the project has no existing hierarchy. Alternative considered: one spec per source directory; rejected because behavior (for example "the card locks after sending") crosses directories.

**Execution rules live in one spec.** Transfers, swaps and wraps share confirmation, locking, multi-transaction records and results, so `transaction-execution` owns them and the action specs (`token-transfers`, `token-swaps`, `native-token-wrapping`) only cover what is specific to each card. Alternative: repeat the rules in each action spec; rejected as it would let them drift apart.

**Behavior-level wording.** Specs name user-visible things (Uniswap V3, ENS, Chainlink feeds, specific chains) where the user relies on them, and avoid function names, libraries and storage mechanics. Where browser storage matters (privacy, reload survival) it is stated as "the user's browser".

**Current behavior, including its limits, is the baseline.** Limits such as quoting swaps only by sell amount, a fixed 0.5% slippage, four price feeds and extension-only wallets are written as what the app does today.

## Risks / Trade-offs

- **Specs were derived by reading code and from earlier ad-hoc verification, not from automated tests** → The tasks include walking through each scenario against the running app and correcting any spec that is wrong before syncing.
- **Some scenarios were never exercised in a real browser or with real funds** (narrow-screen drawer, real wallet extensions, claimed DNS names in ENS) → Review these first; mark any that cannot be confirmed.
- **Wording about the language model is deliberately loose** (for example reply length, suggestions content), since output varies → Scenarios on model-written text describe constraints, not exact wording.
- **Known gaps are not captured as requirements** (swap by receive amount, custom slippage, WalletConnect, wallet activity history, name services other than ENS, more price feeds, server-side persistence, automated tests) → Treat them as candidate future changes.
- **Saved conversations are only as durable as browser storage** → Stated in `conversation-history`; clearing browser data also removes the execution locks.

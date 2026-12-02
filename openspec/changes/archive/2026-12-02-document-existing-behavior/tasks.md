# Tasks

## 1. Structural validation

- [x] 1.1 Run `openspec validate document-existing-behavior --strict` and verify it reports no errors or warnings (fix any requirement over 500 characters, missing WHEN/THEN, or short Purpose).
- [x] 1.2 Run `openspec status --change document-existing-behavior` and verify proposal, specs, design and tasks are all done.

## 2. Review the conversation specs against the app

- [x] 2.1 Walk every scenario in `conversation-chat` in the running app (stop, retry, copy, edit, suggestions, error messages) and verify each matches, correcting the spec where it does not.
- [x] 2.2 Walk every scenario in `conversation-history` (reload restore, titles, delete confirmations, background replies, storage full) and verify each matches, correcting the spec where it does not.
- [x] 2.3 Walk `request-understanding` with sample messages (missing details, bad inputs, "my balance" with and without a wallet, "my last transaction") and verify each scenario's outcome.

## 3. Review the on-chain specs

- [x] 3.1 Verify each `onchain-data-lookups` and `ens-lookups` scenario with live requests (balance, transaction status, price, Fantom, a pasted token, vitalik.eth, an unregistered name) and record any mismatch.
- [x] 3.2 Verify `token-transfers`, `token-swaps` and `native-token-wrapping` scenarios by preparing cards for each case (burn address, large trade, ETH for WETH, unsupported chain) and checking the flags and messages named in the specs.

## 4. Review the wallet and execution specs

- [x] 4.1 Verify `wallet-connection` and `network-switching` with a browser wallet (connect, rejection, network change, switching to a chain the wallet lacks) and record any mismatch.
- [x] 4.2 Verify `transaction-execution`, `transaction-simulation` and `transaction-tracking` on a test network or with a stand-in wallet: rejection retry, post-send lock after reload, approval then swap, result box, simulate failure verdicts, toasts.
- [x] 4.3 Check `result-card-presentation` and `theme-and-layout` at desktop and phone widths and in both themes, and confirm the narrow-screen drawer and collapsed network name behave as written.

## 5. Resolve and record

- [x] 5.1 For each mismatch found above, either edit the spec to match the app or open a separate change to fix the app, and verify no known mismatch remains in the specs.
- [x] 5.2 Add project-level guidance to the `context` field of `openspec/config.yaml` stating the money-safety rules (never send without wallet confirmation, never guess on-chain data) and verify `openspec context --json` still resolves the project.

## Workflow follow-up

- Archive the change so the specs are merged into `openspec/specs/`, and verify `openspec list --specs` lists all fifteen capabilities.

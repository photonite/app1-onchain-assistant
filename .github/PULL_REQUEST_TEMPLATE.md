## Summary
<!-- What does this change and why? Link related issues. -->

## Changes
-

## Testing
- [ ] `yarn lint` passes
- [ ] `yarn build` passes
- [ ] `yarn test` passes (and `yarn eval` before a release, or if the prompt/schema/model changed; `yarn scenario` / `yarn compare` spend money, so run them only on purpose)
- [ ] Tested manually (describe chain/wallet/flow):

## Safety checklist
- [ ] No secrets, keys or `.env*` files committed
- [ ] Nothing new is logged that could hold message text, addresses or hashes
- [ ] A changed per-task model default is backed by `yarn compare --task ...` results and the decision rule in the README
- [ ] Transactions still require explicit user confirmation
- [ ] Inputs are validated before queries or cards
- [ ] Specs in `openspec/specs/` updated if behavior changed
- [ ] `THREAT_MODEL.md` updated if safety behavior changed (approvals, swap limits, chains, token/address flags, prompt inputs)

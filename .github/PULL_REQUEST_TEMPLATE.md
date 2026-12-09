## Summary
<!-- What does this change and why? Link related issues. -->

## Changes
-

## Testing
- [ ] `yarn lint` passes
- [ ] `yarn build` passes
- [ ] `yarn test` passes (and `yarn eval` before a release, or if the prompt/schema/model changed)
- [ ] Tested manually (describe chain/wallet/flow):

## Safety checklist
- [ ] No secrets, keys or `.env*` files committed
- [ ] Transactions still require explicit user confirmation
- [ ] Inputs are validated before queries or cards
- [ ] Specs in `openspec/specs/` updated if behavior changed
- [ ] `THREAT_MODEL.md` updated if safety behavior changed (approvals, swap limits, chains, token/address flags, prompt inputs)

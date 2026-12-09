# threat-model Specification

## Purpose

Defines the written threat model that keeps the app's safety claims honest: what attackers can do, what the product does about it today, and what is still open.

## Requirements

### Requirement: A written threat model is kept
The project SHALL keep a threat model (THREAT_MODEL.md, linked from SECURITY.md) that gives, for each covered area, the threat, what the product does today, the known gaps, a recommended fix, and a status.

#### Scenario: Covered areas
- **WHEN** a maintainer opens the threat model
- **THEN** it covers prompt injection through onchain data (token names and symbols, ENS records), look-alike tokens and addresses (including address poisoning), token approvals, swap limits (slippage, minimum output, deadline, quote staleness), chain mismatch between card and wallet, and chains named by the user (RPC source and chain ID verification)

#### Scenario: Honest status
- **WHEN** an area is only partly mitigated or has an open gap
- **THEN** the threat model says so and does not present it as solved

### Requirement: Unlisted risks are tracked too
The threat model SHALL also list risks outside those areas that were found in the product, such as data leaks through rendered images, unverified model-extracted fields, missing browser hardening, trust in third-party data sources, free-tier abuse, and stale executable cards, together with a suggested order of work.

#### Scenario: A new risk is found
- **WHEN** a new risk is found
- **THEN** it is added to the threat model with its status

### Requirement: Behavior changes keep the threat model current
A change that adds or alters safety behavior in these areas SHALL update the threat model in the same change, and a gap that is fixed SHALL be marked as fixed in its status rather than deleted without trace.

#### Scenario: A gap is fixed
- **WHEN** a change adds a swap deadline
- **THEN** the threat model's swap-limits section and status reflect it, and the relevant spec describes the new behavior

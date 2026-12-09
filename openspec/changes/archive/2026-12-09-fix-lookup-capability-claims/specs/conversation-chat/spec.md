# Spec Delta

## MODIFIED Requirements

### Requirement: Replies never invent on-chain data
The system SHALL ground statements about balances, prices and transactions in lookup results it was given, SHALL keep replies short when a card already shows the data, and SHALL say it could not fetch something rather than guess. It SHALL NOT claim it is unable to look up something the app supports (balances, transaction status, token information, prices, ENS names); when no lookup ran for a message, it SHALL offer the lookup instead of saying it cannot.

#### Scenario: Lookup result available
- **WHEN** a card shows a lookup result
- **THEN** the written reply adds at most a couple of sentences of context and does not repeat the card's fields

#### Scenario: Lookup failed
- **WHEN** the live lookup fails
- **THEN** the reply says it failed and suggests trying again, without stating any figures

#### Scenario: No lookup ran
- **WHEN** a connected user asks something such as "my address" and no balance lookup ran
- **THEN** the reply does not say it cannot look up balances, and offers to check that address's balance, without stating any balance

#### Scenario: Any address, not only the connected one
- **WHEN** a user gives an address or ENS name that is not their connected wallet and no balance lookup ran
- **THEN** the reply offers to check that address's balance, and never implies lookups work only for the connected wallet

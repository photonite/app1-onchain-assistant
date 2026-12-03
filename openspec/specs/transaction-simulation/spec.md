# transaction-simulation Specification

## Purpose

Defines the Simulate action: a dry run of a card's transaction against the chain's current state, using the user's own address, that reports what would happen without sending anything.

## Requirements

### Requirement: Simulate before executing
The system SHALL offer a Simulate button on transfer, swap and wrap cards that runs the card's transaction as the connected account against current chain state, and SHALL NOT send any transaction or ask the wallet to sign anything while simulating.

#### Scenario: Simulating a transfer
- **WHEN** the user presses Simulate on a 0.01 ETH transfer card
- **THEN** a verdict appears and the wallet is not asked to send or sign anything

#### Scenario: No wallet connected
- **WHEN** no wallet is connected
- **THEN** pressing Simulate asks the user to connect a wallet, since the user's address is needed

### Requirement: Success verdict
The system SHALL, when the transaction would succeed, show "Simulation: this would succeed", the expected balance before and after with signed changes for the native coin and tokens involved, and the estimated gas and network fee.

#### Scenario: Swap would succeed
- **WHEN** a swap would succeed
- **THEN** the panel lists the expected changes such as ETH -0.01 and USDC +16.66, with estimated gas and fee

### Requirement: Failure verdict
The system SHALL, when the transaction would fail, show "Simulation: this would fail" with the reason in plain language and advise not to send it as is. When the reason is an expired price it SHALL advise asking for a fresh quote.

#### Scenario: Insufficient funds
- **WHEN** the user simulates a transfer larger than their balance
- **THEN** the verdict says it would fail because the balance doesn't cover the amount plus fees

#### Scenario: Expired quote
- **WHEN** a swap quote is too old to meet its minimum received
- **THEN** the verdict says the price moved and advises asking for a fresh quote

### Requirement: Balance shortfall verdict
The system SHALL report a failed simulation with the same plain balance explanation used before sending, instead of a raw error, when the wallet cannot cover the amount or the estimated network fee.

#### Scenario: Simulating without enough funds
- **WHEN** the user simulates a card the wallet cannot afford
- **THEN** the verdict is a failure that names the token, the balance and the amount needed

### Requirement: Approval and swap are simulated together
The system SHALL simulate a swap that needs an approval as the approval followed by the swap in one sequence, and show each step's result.

#### Scenario: Approval needed
- **WHEN** a USDC to ETH swap needs an approval
- **THEN** the verdict shows "Approval ✓ → Swap ✓" and the swap is not reported as failing for lack of allowance

### Requirement: Simulation is optional and advisory
The system SHALL let the user execute without simulating, SHALL allow simulating again at any time, SHALL say the result can differ if prices move, and SHALL hide Simulate once the card has been executed or while it is running.

#### Scenario: Simulate again
- **WHEN** a verdict is shown
- **THEN** the button reads "Simulate again" and re-runs it against the latest state

#### Scenario: After execution
- **WHEN** the card's transaction has been sent
- **THEN** Simulate is no longer shown

### Requirement: Networks that cannot simulate
The system SHALL say plainly that a network's data service does not support simulation when that is the case, instead of guessing.

#### Scenario: Unsupported network
- **WHEN** the data service for a network cannot simulate
- **THEN** the panel says it can't preview this one

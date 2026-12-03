# token-transfers Specification

## Purpose

Defines how the assistant prepares a transfer of a native coin or an ERC-20 token, what the transfer card shows, and which recipient risks it warns about before the user decides to send.

## Requirements

### Requirement: Transfer cards
The system SHALL prepare a transfer card showing the sender (the connected wallet, or "Wallet not connected"), the recipient, the token and amount, and an estimated network fee, for native coins and for any ERC-20 token. Preparing a card SHALL NOT send anything.

#### Scenario: Native transfer
- **WHEN** the user asks to send 0.01 ETH to an address on Ethereum
- **THEN** a transfer card shows the recipient, "-0.01 ETH" and an estimated fee

#### Scenario: Token transfer
- **WHEN** the user asks to send 5 USDC to an address on Base
- **THEN** the card shows the USDC amount with the token's icon and contract controls

#### Scenario: No wallet yet
- **WHEN** no wallet is connected
- **THEN** the card is still prepared and shows "Wallet not connected" as the sender

### Requirement: Required details
The system SHALL require a recipient, an amount, a token and a chain for a transfer, using the connected wallet's network when none is named, and SHALL reject an amount with more decimal places than the token supports.

#### Scenario: Too many decimals
- **WHEN** the user sends 0.1234567 of a token with 6 decimals
- **THEN** the reply says the token supports at most 6 decimal places and no card is prepared

#### Scenario: Missing recipient
- **WHEN** the user says "send 5 USDC" without a recipient
- **THEN** the assistant asks who should receive it

### Requirement: Fee estimate
The system SHALL estimate the fee from the current gas price using 21,000 gas for a native transfer and 65,000 gas for a token transfer, and SHALL label it as an estimate.

#### Scenario: Testnet fee
- **WHEN** the fee is estimated on a testnet
- **THEN** it is shown in the testnet's coin only, with no US dollar value, since testnet coins have no real worth

#### Scenario: Estimated fee
- **WHEN** a transfer card is shown
- **THEN** its fee is prefixed with "~" to mark it as approximate

### Requirement: Recipient risk flags
The system SHALL flag risky recipients on the transfer card: a burn address (high), the token's own contract (high), another smart contract (medium), a delegated account (low, informational) and an address with no history and no balance (low). For an obviously dangerous recipient the assistant MAY instead warn in text and ask the user to confirm before any card is prepared.

#### Scenario: Burn address
- **WHEN** a card is prepared for the zero address or the well-known burn address
- **THEN** a high-severity "Burn address" flag says funds sent there are permanently lost

#### Scenario: Token contract
- **WHEN** a card is prepared for a recipient that is the token's own contract
- **THEN** a high-severity flag warns the tokens are usually unrecoverable

#### Scenario: Warned before a card
- **WHEN** the recipient is the token's own contract or a burn address
- **THEN** the assistant may reply with a text warning and ask the user to confirm instead of preparing the card

#### Scenario: Smart contract recipient
- **WHEN** the recipient is a smart contract
- **THEN** a medium flag says to make sure it can receive and release the funds

#### Scenario: New address
- **WHEN** the recipient has never transacted and holds nothing
- **THEN** a low flag says there is no history and to double-check the address

#### Scenario: Delegated wallet
- **WHEN** the recipient is an ordinary wallet that delegates to contract code
- **THEN** it is described as a delegated account, not as a smart contract

### Requirement: Reply knows whether the wallet can afford the action
The system SHALL, when a wallet is connected and a transfer, swap or wrap card is prepared, read the wallet's balance of the token spent and of the native coin on the card's network, and SHALL give the written reply the balances, the amount needed and the verdict, so the reply agrees with the card. When the wallet cannot afford the action the reply SHALL say what is short and SHALL NOT tell the user to go ahead and confirm; when it can, the reply SHALL NOT dwell on balances.

#### Scenario: Not enough tokens
- **WHEN** a wallet holding 42.19 USDC asks to send 500 USDC
- **THEN** the reply states the wallet holds 42.19 USDC and the transfer needs 500, and suggests a smaller amount or getting more USDC

#### Scenario: Enough funds
- **WHEN** the wallet holds enough for the amount and fee
- **THEN** the reply does not raise balances

#### Scenario: No wallet connected
- **WHEN** no wallet is connected
- **THEN** no balance is checked and the reply says nothing about the user's funds

#### Scenario: Balances unreadable
- **WHEN** the balances cannot be read
- **THEN** the reply is written without balance information and does not guess

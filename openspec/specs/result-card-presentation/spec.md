# result-card-presentation Specification

## Purpose

Defines how structured answers are presented as cards, and how addresses, hashes, tokens, amounts and risk flags are shown consistently everywhere in the app.

## Requirements

### Requirement: Answers are shown as cards
The system SHALL present lookups and prepared actions as typed cards (balance, transaction, price, transfer, swap, wrap, network switch and ENS) shown above the assistant's short written reply, each labelled with its network where one applies.

#### Scenario: Balance answer
- **WHEN** the user asks for a balance
- **THEN** a balance card with a network pill appears above a brief written comment

### Requirement: Addresses, hashes and token contracts
The system SHALL show every address, transaction hash and token contract in shortened form (such as 0xd8dA…6045) with the full value on hover, a copy icon, and, when the chain is known, an explorer icon. When the chain is unknown it SHALL offer copy only.

#### Scenario: Copying
- **WHEN** the user presses the copy icon beside an address
- **THEN** the full address is copied and the control's icon briefly changes to a checkmark

#### Scenario: Explorer link
- **WHEN** the chain is known
- **THEN** the explorer icon's tooltip reads "View on" followed by that chain's explorer name and opens the matching page for an address, transaction or token

#### Scenario: Unknown chain
- **WHEN** the chain is not known for an address in a message
- **THEN** only the copy control is shown

### Requirement: Token amounts
The system SHALL show token amounts with the token's icon, thousands separators, and a sign with color (red for amounts leaving, green for amounts arriving), falling back to a letter avatar when an icon cannot be loaded. A token other than the native coin SHALL also offer copy and explorer controls for its contract.

#### Scenario: Missing icon
- **WHEN** a token's icon fails to load
- **THEN** a colored letter avatar is shown in its place

#### Scenario: Native coin
- **WHEN** an amount is in the chain's native coin
- **THEN** no contract controls are shown for it

### Requirement: Risk flags
The system SHALL show risk flags as colored labels by severity (high, medium, low, informational), each with its explanation visible beneath the labels and on hover.

#### Scenario: Several flags
- **WHEN** a card has a high and an informational flag
- **THEN** both labels appear in different colors with their explanations listed

### Requirement: Estimated and exact values are distinguished
The system SHALL mark estimates (such as expected fees) with "~" and describe quotes as able to change before the transaction is mined.

#### Scenario: Swap quote note
- **WHEN** a swap card is shown
- **THEN** a note says the quote comes from Uniswap V3 pools read from the chain and can change before the transaction is mined

### Requirement: Price card
The system SHALL show a price card with the pair, a prominent dollar price, the data source and when it was last updated.

#### Scenario: ETH price
- **WHEN** the user asks for the price of ETH
- **THEN** the card shows "ETH / USD", the price, "Chainlink price feed on Ethereum" and the update time

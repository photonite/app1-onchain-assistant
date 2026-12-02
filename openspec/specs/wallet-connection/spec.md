# wallet-connection Specification

## Purpose

Defines how the user connects a browser wallet, how the connected account and network are shown, and how that wallet is shared with the assistant, without the app ever holding keys.

## Requirements

### Requirement: Connect a browser wallet
The system SHALL offer a "Connect wallet" control that opens a dialog listing the browser-extension wallets it detects, and connecting SHALL only share the user's public address. It SHALL work with browser-extension wallets only.

#### Scenario: Wallet detected
- **WHEN** the user opens the dialog and picks a detected wallet
- **THEN** the wallet asks for approval and, once approved, the dialog closes and the header shows the connected account

#### Scenario: No wallet installed
- **WHEN** no browser wallet is available and the user tries to connect
- **THEN** the dialog says no browser wallet was detected and suggests installing one

#### Scenario: Request rejected
- **WHEN** the user rejects the connection request in the wallet
- **THEN** the dialog says the connection request was rejected

#### Scenario: Closing the dialog
- **WHEN** the user presses Escape, the close button, or clicks outside
- **THEN** the dialog closes

### Requirement: Connected account and network display
The system SHALL show in the header the connected network's icon and name beside the account's shortened address, keep it current as the wallet changes network, and show the network name by its real name even for chains outside the popular set. On narrow screens the network name MAY collapse to its icon.

#### Scenario: Connected on Base
- **WHEN** the wallet is connected on Base
- **THEN** the header shows the Base icon, "Base" and the shortened address

#### Scenario: Network changes
- **WHEN** the user changes network inside their wallet
- **THEN** the header updates without a reload

#### Scenario: Chain outside the popular set
- **WHEN** the wallet is on Fantom
- **THEN** the header shows "Fantom", not just a chain number

### Requirement: Account menu
The system SHALL provide a menu from the connected button showing the full address with copy and explorer controls, the network, a list of networks to switch to, and a Disconnect action.

#### Scenario: Disconnecting
- **WHEN** the user chooses Disconnect
- **THEN** the wallet is disconnected and the header offers "Connect wallet" again

### Requirement: Wallet shared with the assistant
The system SHALL send the connected address and network ID with each chat request, so the assistant can resolve "my balance" and default the network, and SHALL send no wallet information when none is connected. The system SHALL NEVER request or store private keys or seed phrases.

#### Scenario: Connected request
- **WHEN** a wallet is connected and the user sends a message
- **THEN** the request carries the wallet's address and network

#### Scenario: Disconnected request
- **WHEN** no wallet is connected
- **THEN** the request carries no wallet

### Requirement: Actions need a wallet only when executed
The system SHALL prepare balance, quote and transfer cards without a connected wallet, and SHALL ask the user to connect one only when they try to execute or simulate.

#### Scenario: Preparing without a wallet
- **WHEN** the user asks for a swap quote with no wallet connected
- **THEN** the quote card is shown, with "Connect wallet to continue" in place of the execute button

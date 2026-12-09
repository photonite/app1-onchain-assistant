# network-switching Specification

## Purpose

Defines how the user moves their wallet to another network, either by asking in chat or from the wallet menu, including chains the wallet has never heard of.

## Requirements

### Requirement: Switch network from chat
The system SHALL show a switch-network card with a button when the user asks to switch their wallet to a chain, naming that chain, and the button SHALL ask the wallet to switch.

#### Scenario: Asking to switch
- **WHEN** the user says "switch to Base"
- **THEN** a card titled "Action: Switch network" with a "Switch to Base" button is shown

#### Scenario: Already there
- **WHEN** the wallet is already on that network
- **THEN** the card shows "Connected to Base" instead of a button

#### Scenario: No wallet
- **WHEN** no wallet is connected
- **THEN** the card offers "Connect wallet to switch"

### Requirement: Chains the wallet does not know
The system SHALL, when the wallet does not know the requested chain, ask the wallet to add it with the chain's name, native currency, public endpoint and block explorer, and then switch to it, leaving the final approval to the user in their wallet.

#### Scenario: Unknown chain
- **WHEN** the user asks to switch to Fantom and the wallet reports it does not know that chain
- **THEN** the wallet is asked to add Fantom with its details and then switched, and the card shows "Connected to Fantom"

### Requirement: Switch from the wallet menu
The system SHALL list the popular chains, followed by a "Testnets" group of the curated testnets, in the connected wallet's menu, mark the current one, and switch on selection, showing a message when the wallet refuses or fails.

#### Scenario: Choosing a network
- **WHEN** the user opens the wallet menu and picks "Base"
- **THEN** the wallet is asked to switch and the header shows Base once it does

#### Scenario: Choosing a testnet
- **WHEN** the user opens the wallet menu and picks "Sepolia" under "Testnets"
- **THEN** the wallet is asked to switch and the header shows Sepolia once it does

#### Scenario: Switch refused
- **WHEN** the wallet rejects the switch
- **THEN** a message explains it and the network is unchanged

### Requirement: Failure and retry
The system SHALL show the reason when a switch fails and offer Retry.

#### Scenario: Rejected in wallet
- **WHEN** the user rejects the switch in their wallet
- **THEN** the card shows "You rejected the request in your wallet." with a Retry button

### Requirement: Automatic switching for actions
The system SHALL ask the wallet to switch to a card's network before executing a transfer, swap or wrap that belongs to a different network.

#### Scenario: Executing on another network
- **WHEN** the wallet is on Ethereum and the user executes a Base card
- **THEN** the wallet is asked to switch to Base before the transaction is requested

#### Scenario: Wallet stays on the wrong network
- **WHEN** the wallet is not on the card's network when the transaction is about to be sent
- **THEN** nothing is sent and the user is told to switch networks manually

### Requirement: Only known chains, with no user-supplied RPC
The system SHALL resolve a chain the user names (by name or chain ID) only to a chain in its built-in list, and SHALL take that chain's RPC address and block explorer from the same list. A user or the assistant SHALL NOT be able to supply an RPC address.

#### Scenario: Unknown chain
- **WHEN** the user names a chain that is not in the list
- **THEN** the chain is not recognized and nothing runs

#### Scenario: Adding a chain to the wallet
- **WHEN** the wallet does not know a chain the user switches to
- **THEN** the wallet is asked to add it using the listed RPC and explorer, and the wallet shows its own approval dialog

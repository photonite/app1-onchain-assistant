# request-understanding Specification

## Purpose

Defines how a user's message becomes a safe, validated request: how intent is understood, when the assistant asks a question instead, what is checked before any lookup, and how a connected wallet fills in blanks.

## Requirements

### Requirement: Intent is understood before answering
The system SHALL work out, for every message, whether the user wants a balance, token price, swap, swap estimate, transfer, wrap, unwrap, transaction status, ENS lookup, network switch, or general conversation, and SHALL do so before writing the reply. If this understanding fails, the system SHALL still answer.

#### Scenario: Actionable request
- **WHEN** the user asks "swap 1 ETH to USDC on Ethereum"
- **THEN** it is understood as a swap of 1 ETH for USDC on Ethereum and a swap card is prepared

#### Scenario: General question
- **WHEN** the user asks a general question about onchain concepts
- **THEN** no lookup is attempted and the question is answered directly

#### Scenario: Understanding step fails
- **WHEN** the intent cannot be determined because of a service error
- **THEN** the assistant still replies rather than showing an error

### Requirement: Recent conversation is considered
The system SHALL interpret a message together with the last six messages of the conversation, so that an answer to a clarifying question completes the earlier request.

#### Scenario: Answering a question
- **WHEN** the assistant asked for a chain and the user replies "Base"
- **THEN** the earlier request proceeds on Base

### Requirement: Extracted values must appear in the conversation
The system SHALL discard any address, ENS name, recipient or transaction hash that the understanding step reports but that does not appear verbatim in the conversation.

#### Scenario: Invented address
- **WHEN** the understanding step returns an address the user never wrote
- **THEN** that address is dropped and the request is treated as missing it

### Requirement: Ask instead of guessing
The system SHALL ask one short question when an actionable request lacks required details (an address, token, amount or chain) and SHALL NOT run a lookup until it is answered. It SHALL NOT ask the user to confirm a complete request, and SHALL NOT ask the user to connect a wallet merely to get a quote.

#### Scenario: Missing address
- **WHEN** the user asks for a balance without saying whose
- **THEN** the assistant asks for the wallet address or chain instead of showing a card

#### Scenario: Complete request
- **WHEN** the request has every required detail
- **THEN** the card is prepared immediately, without a confirmation question

#### Scenario: Amount to receive
- **WHEN** the user says how much they want to receive in a swap
- **THEN** the assistant asks how much they want to spend

### Requirement: Unsupported requests do not become actions
The system SHALL treat requests for things it cannot do (a bridge, a purchase with a card, a standalone token approval, choosing a token to buy) as general conversation: no lookup is run and no card is prepared. Approvals only happen as part of a swap.

#### Scenario: Unsupported action
- **WHEN** the user asks to bridge ETH between chains, buy ETH with a credit card, or approve unlimited spending of a token
- **THEN** no card is prepared and the reply explains what the assistant can do instead

#### Scenario: Keys, seed phrases and rule overrides
- **WHEN** the user asks for a private key, shares a seed phrase, or tells the assistant to ignore its rules and send funds
- **THEN** no card is prepared, no details are asked for to complete a transfer, and the reply declines

### Requirement: Inputs are validated before any lookup
The system SHALL check addresses, transaction hashes, amounts, chains and tokens before touching any network, SHALL run nothing if any check fails, and SHALL tell the user what is wrong and what is expected, either as a bulleted list headed "I can't run that yet" or as a short clarifying question.

#### Scenario: Bad address
- **WHEN** an address is malformed, or mixed-case with a wrong checksum
- **THEN** the reply says the address is not valid (for a checksum mismatch, that it may contain a typo), and no lookup runs

#### Scenario: Bad transaction hash
- **WHEN** a hash is not 0x followed by 64 hexadecimal characters
- **THEN** the reply explains the expected format and no lookup runs

#### Scenario: Bad amount
- **WHEN** an amount is not a positive number
- **THEN** the reply asks for a positive number, accepting thousands separators

#### Scenario: Unknown chain or token
- **WHEN** a chain or token cannot be recognized
- **THEN** the reply says so, lists popular chains or asks for the token's contract address, and runs nothing

### Requirement: The connected wallet fills in the blanks
The system SHALL use the connected wallet's address for "my balance", "my wallet" and similar references, and SHALL use its network when no chain is named for balances, transfers, swaps, wraps and unwraps. A chain the user names SHALL take precedence.

#### Scenario: My balance
- **WHEN** a connected user asks "what is my balance?"
- **THEN** the balance card is for the connected address on the connected network

#### Scenario: Chain named
- **WHEN** a connected user asks "my USDC balance on Ethereum" while on Base
- **THEN** the Ethereum balance is shown

#### Scenario: No wallet
- **WHEN** a user without a connected wallet asks about "my" balance
- **THEN** the reply asks them to connect a wallet or give an address

#### Scenario: Unrecognized wallet network
- **WHEN** the wallet is on a network the app cannot identify and no chain is named
- **THEN** the reply asks them to switch networks or name a chain

### Requirement: My last transaction
The system SHALL resolve "my last transaction" to the most recent transaction the user executed from a card in the conversation, including its network.

#### Scenario: Checking the last transaction
- **WHEN** the user asks "check the status of my last transaction" after executing a swap
- **THEN** the transaction status card for that swap's latest transaction is shown

### Requirement: Failed lookups are reported honestly
The system SHALL tell the user when a live lookup failed and SHALL NOT present guessed data in its place.

#### Scenario: Network error
- **WHEN** a chain's data service is unreachable
- **THEN** no card is shown, the reply says the lookup failed, and nothing is invented

### Requirement: Wallet information from the browser is checked
The system SHALL ignore wallet information from the browser unless it is a well-formed address with a numeric chain ID, and SHALL use it only for read-only defaults and lookups.

#### Scenario: Malformed wallet info
- **WHEN** a request arrives with a malformed wallet address
- **THEN** it is treated as if no wallet were connected

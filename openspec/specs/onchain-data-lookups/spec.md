# onchain-data-lookups Specification

## Purpose

Defines the read-only on-chain lookups the assistant performs live: which chains and tokens it understands, and what balance, transaction-status and price answers contain.

## Requirements

### Requirement: Supported chains
The system SHALL support Ethereum, Base, Optimism, Arbitrum, Polygon, BNB Chain, Avalanche, Gnosis, Linea and Scroll as popular chains, SHALL support the curated testnets Sepolia, Base Sepolia, Optimism Sepolia, Arbitrum Sepolia and Polygon Amoy, and SHALL also support any other chain the user names or gives by numeric chain ID, using that chain's public data endpoint. Operators SHALL be able to override a chain's endpoint through configuration.

#### Scenario: Popular chain by alias
- **WHEN** the user writes "bnb chain", "arb" or "op"
- **THEN** the corresponding popular chain is used

#### Scenario: Testnet by name
- **WHEN** the user asks for their balance on "Sepolia" or "base sepolia"
- **THEN** the curated testnet is used, the same lookups work as on mainnets, and the card shows the testnet's name and explorer

#### Scenario: Other chain
- **WHEN** the user asks about "Fantom" or "chain 250"
- **THEN** that chain is used and the card shows its real name

#### Scenario: Unknown chain
- **WHEN** a chain name or ID matches nothing
- **THEN** the user is told it was not recognized and shown the popular chains

### Requirement: Token resolution
The system SHALL resolve a token the user names by, in order: the chain's native coin (POL also answers to MATIC), the built-in well-known tokens, the Uniswap default token list for that chain, or a pasted contract address. It SHALL accept any ERC-20 contract by address and SHALL reject an address that is not an ERC-20 token.

#### Scenario: Symbol on a list
- **WHEN** the user names PEPE on Ethereum
- **THEN** the listed PEPE token for Ethereum is used

#### Scenario: Unknown symbol
- **WHEN** a symbol is on no list for that chain
- **THEN** the user is asked for the token's contract address

#### Scenario: Not a token
- **WHEN** the user gives a contract address that is not an ERC-20
- **THEN** the user is told it does not look like an ERC-20 token on that chain

### Requirement: Balance lookups
The system SHALL show, for an address on a chain, the native balance plus any non-zero balances of the chain's well-known tokens, or only the one token the user asked for, as a balance card. Balances SHALL be read live from the chain.

#### Scenario: Overview
- **WHEN** the user asks for an address's balance on Base without naming a token
- **THEN** the card shows ETH and any non-zero USDC, DAI or WETH balances

#### Scenario: One token
- **WHEN** the user asks for the USDC balance of an address
- **THEN** only the USDC balance is shown, read from the token contract

#### Scenario: Chain without built-in tokens
- **WHEN** the chain has no well-known token list
- **THEN** the card shows the native balance only

### Requirement: Transaction status lookups
The system SHALL show a transaction's status (success, reverted, pending or not found), block, sender, recipient, network fee, and up to eight token movements sent or received by the sender. It SHALL flag unlimited token approvals, reverted transactions, and contract interactions whose internal native transfers are not shown.

#### Scenario: Confirmed swap
- **WHEN** the user looks up a confirmed transaction that sent one token and received another
- **THEN** the card shows both movements, the fee, the block and any flags

#### Scenario: Not found
- **WHEN** the transaction is unknown to the chain's data service
- **THEN** the card says "Not found" and that it may be on another chain or too old to be kept

#### Scenario: Pending
- **WHEN** the transaction is known but not yet mined
- **THEN** the card shows "Pending"

### Requirement: Token price lookups
The system SHALL answer price questions for any token in US dollars, naming the source and the time of the price. It SHALL use, in order: Chainlink price feeds on Ethereum for ETH, BTC, LINK and USDC (and for the native ETH of any chain); an on-chain Uniswap V3 quote of the token into USDC on the token's chain; and DefiLlama's public price API where no usable pool exists. When no chain is named it SHALL price the token on Ethereum, except that a symbol with a Chainlink feed uses the feed.

#### Scenario: Token with a Chainlink feed
- **WHEN** the user asks for the price of ETH or BTC
- **THEN** a price card shows the USD price, "Chainlink price feed on Ethereum" and when the feed last updated

#### Scenario: Any other token
- **WHEN** the user asks for the price of PEPE
- **THEN** a price card shows its dollar price, labelled as a Uniswap V3 pool quote on Ethereum, with enough digits for a very small price

#### Scenario: Token on another chain
- **WHEN** the user asks for the price of a token on a chain without Uniswap support
- **THEN** the price comes from DefiLlama and the card says so

#### Scenario: No price available
- **WHEN** no source knows the token
- **THEN** no card is shown and the reply says no price could be found for it on that chain

#### Scenario: Testnets
- **WHEN** the user asks for a price on a testnet
- **THEN** the reply says testnet coins and tokens have no market price

### Requirement: Value of an amount
The system SHALL, when a price question names a quantity ("how much is 3 LINK worth"), show the dollar value of that quantity beside the unit price.

#### Scenario: Quantity given
- **WHEN** the user asks how much 3 LINK is worth in dollars
- **THEN** the price card shows "3 LINK is worth" and the total, and the price of one LINK

### Requirement: Fee estimates in dollars
The system SHALL show network fees in the chain's native coin and, when that coin is ETH, an approximate US dollar value.

#### Scenario: ETH chain
- **WHEN** a card shows a fee on an ETH-based chain
- **THEN** the fee appears with a dollar estimate such as "($0.06)"

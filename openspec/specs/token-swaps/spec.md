# token-swaps Specification

## Purpose

Defines how the assistant quotes a swap between two tokens using live Uniswap V3 liquidity, what the swap card tells the user, and the protections and warnings that apply before anything is sent.

## Requirements

### Requirement: Live quotes from Uniswap V3
The system SHALL quote swaps from Uniswap V3 pools read directly from the chain, without any third-party price service, on Ethereum, Base, Optimism, Arbitrum, Polygon, BNB Chain and Avalanche, and on the Sepolia, Base Sepolia, Optimism Sepolia and Arbitrum Sepolia testnets. On any other chain it SHALL say swaps are not available there and list the supported chains.

#### Scenario: Supported chain
- **WHEN** the user asks to swap 1 ETH to USDC on Ethereum
- **THEN** a swap card shows a live quote

#### Scenario: Unsupported chain
- **WHEN** the user asks to swap on a chain without Uniswap V3 support
- **THEN** no card is shown and the reply lists the chains where swaps work

#### Scenario: Testnet swap
- **WHEN** the user asks to swap ETH for a token on Sepolia
- **THEN** a quote is read from the testnet's Uniswap V3 deployment, or the user is told there is no liquidity if the pool does not exist

### Requirement: Sell amount
The system SHALL quote swaps by the amount to sell. It SHALL accept any token the user can name, including long-tail tokens and the chain's native coin on either side.

#### Scenario: Long-tail token
- **WHEN** the user asks to swap 500 USDC for PEPE on Ethereum
- **THEN** the quote routes through available pools and shows how much PEPE would be received

#### Scenario: Native coin
- **WHEN** the user swaps AVAX for USDC on Avalanche
- **THEN** the card treats AVAX as the coin being paid and no token approval is involved

### Requirement: Best route
The system SHALL choose the route giving the largest output among direct pools and two-step routes through the wrapped native coin or major stablecoins, and SHALL show the route, with the pool fee tiers used, on the card.

#### Scenario: Two-step route
- **WHEN** no direct pool is best
- **THEN** the card shows a route such as "USDC → WETH → PEPE" with both pool fees

### Requirement: Swap card contents
The system SHALL show on the swap card what the user pays, what they receive, the rate, the minimum received after slippage, the route, the price impact and an estimated fee.

#### Scenario: Reading a quote
- **WHEN** a swap card is shown
- **THEN** it displays "Pay", "Receive", "Rate", "Min. received" with the slippage percentage, "Route", "Price impact" and "Est. fee"

### Requirement: Slippage protection
The system SHALL set the swap's minimum received to 99.5% of the quoted output (0.5% slippage) and the transaction SHALL fail rather than complete below that minimum.

#### Scenario: Price moves against the user
- **WHEN** the price moves more than 0.5% before the swap is mined
- **THEN** the swap does not complete and the user is told the price moved too much and to get a fresh quote

### Requirement: Price impact and token warnings
The system SHALL compare the trade's rate to the rate of a tiny trade on the same route and flag a price impact of at least 1% as medium and at least 5% as high. It SHALL flag a token that is not on the Uniswap token list as a medium risk.

#### Scenario: Large trade
- **WHEN** a quote's price impact is at least 5%
- **THEN** a high-severity "Very high price impact" flag suggests a smaller amount

#### Scenario: Unlisted token
- **WHEN** a token is given by a contract address that is not on the token list
- **THEN** a medium "Token not on a trusted list" flag asks the user to make sure it is the real token

### Requirement: Native coin and its wrapped token
The system SHALL treat swapping a native coin for its own wrapped token (or back) as a wrap or unwrap, not a swap, and SHALL refuse to swap a token for itself.

#### Scenario: ETH for WETH
- **WHEN** the user asks to swap ETH for WETH
- **THEN** a wrap card is shown instead of a swap card

#### Scenario: Same token
- **WHEN** both sides are the same token
- **THEN** the reply says there is nothing to swap

### Requirement: No liquidity
The system SHALL say when no route exists for a pair on that chain.

#### Scenario: No pool
- **WHEN** no Uniswap route can be found
- **THEN** the reply says it couldn't find a route and that there may be no liquidity

### Requirement: Swap estimates
The system SHALL work out a swap without preparing a transaction when the user asks how much they would get or need, in either direction: how much of one token an amount of another would fetch, or how much of one token is needed to receive an amount of another. Estimates SHALL come from the same live Uniswap V3 route search as swaps, using exact-output quotes for the second direction, and SHALL show what would be paid, what would be received, the rate, the route and the price impact, with the same price-impact and untrusted-token warnings as swaps. An estimate card SHALL have no execute or simulate controls.

#### Scenario: How much will I get
- **WHEN** the user asks how much USDC they would get for 2 ETH
- **THEN** an estimate card shows paying 2 ETH and receiving about the quoted USDC amount, with the rate and route

#### Scenario: How much do I need
- **WHEN** the user asks how many ETH they need to get 1000 USDC
- **THEN** an estimate card shows paying the required ETH and receiving exactly 1000 USDC

#### Scenario: Asking to actually swap
- **WHEN** the user asks to swap, trade or exchange tokens
- **THEN** a swap card is prepared instead of an estimate

#### Scenario: Unsupported chain or no liquidity
- **WHEN** the chain has no supported swaps or the pair has no pool
- **THEN** the user is told so and no card is shown

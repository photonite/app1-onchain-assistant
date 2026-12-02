# native-token-wrapping Specification

## Purpose

Defines wrapping a chain's native coin into its wrapped token (for example POL to WPOL) and unwrapping it back, which always happens one-to-one with no price or slippage.

## Requirements

### Requirement: Wrap and unwrap cards
The system SHALL prepare a wrap card when the user wants to convert a native coin into its wrapped token, and an unwrap card for the reverse, showing the amount paid, the identical amount received, a 1:1 rate and an estimated fee. Preparing a card SHALL NOT send anything.

#### Scenario: Wrapping POL
- **WHEN** the user asks to wrap 10 POL on Polygon
- **THEN** a card titled "Action: Wrap" shows "-10 POL", "+10 WPOL" and the rate "1 POL = 1 WPOL (always 1:1, no slippage)"

#### Scenario: Unwrapping
- **WHEN** the user asks to unwrap 5 WPOL on Polygon
- **THEN** a card titled "Action: Unwrap" shows "-5 WPOL" and "+5 POL"

### Requirement: Supported chains
The system SHALL support wrapping on Ethereum, Base, Optimism, Arbitrum, Polygon, BNB Chain, Avalanche, Gnosis, Linea and Scroll, and SHALL say so when it does not know a chain's wrapped token.

#### Scenario: Chain without a known wrapped token
- **WHEN** the user asks to wrap on a chain whose wrapped token is not known
- **THEN** the reply says it doesn't know the wrapped version of the native coin there yet and no card is shown

### Requirement: Conversion phrased as a swap
The system SHALL treat requests such as "swap ETH for WETH" or "swap WBNB to BNB" as a wrap or an unwrap.

#### Scenario: Unwrap phrased as swap
- **WHEN** the user asks to swap 2 WBNB to BNB on BNB Chain
- **THEN** an unwrap card for 2 WBNB is shown

### Requirement: No approval and no slippage
The system SHALL NOT require a token approval for wrapping or unwrapping and SHALL NOT apply slippage, since the exchange is always one to one.

#### Scenario: Executing an unwrap
- **WHEN** the user executes an unwrap
- **THEN** a single transaction is sent, with no approval step

### Requirement: Gas reminder and amount checks
The system SHALL remind the user, with an informational flag, to keep some native coin for fees when wrapping, and SHALL reject amounts with more decimals than the coin supports.

#### Scenario: Wrap reminder
- **WHEN** a wrap card is shown
- **THEN** it carries the flag "Keep some POL for gas" (using the chain's coin) explaining fees are paid in that coin

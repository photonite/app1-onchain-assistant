# transaction-execution Specification

## Purpose

Defines what happens when the user executes a transfer, swap or wrap from a card: wallet confirmation, approvals, success and failure, the permanent lock once a transaction is sent, the result shown, and what the assistant remembers afterwards.

## Requirements

### Requirement: Nothing is sent without wallet confirmation
The system SHALL send a transaction only after the user presses the card's action button and then confirms in their own wallet, and SHALL NOT hold keys or sign on the user's behalf.

#### Scenario: User declines in the wallet
- **WHEN** the user rejects the request in their wallet
- **THEN** no transaction is sent and the card shows "You rejected the request in your wallet."

#### Scenario: Preparing a card
- **WHEN** the assistant prepares a transfer, swap or wrap card
- **THEN** nothing is sent until the user executes it

### Requirement: Balance check before sending
The system SHALL check that the connected wallet holds enough of the token being spent, and enough of the network's native coin for that amount (when it is the native coin) plus the card's estimated network fee, before asking the wallet to confirm anything. The check SHALL use the card's own network regardless of which network the wallet is on, SHALL read balances from the network's public endpoint, and SHALL NOT block the user when balances cannot be read.

#### Scenario: Not enough tokens
- **WHEN** a wallet holding 3.2 USDC runs a card that sends or sells 5 USDC
- **THEN** nothing is sent to the wallet and the card shows "Insufficient USDC: you have 3.2 but this needs 5."

#### Scenario: Not enough for fees
- **WHEN** the wallet holds the token amount but less native coin than the estimated network fee
- **THEN** the card explains that there is not enough of the native coin for network fees, with the balance and the amount needed

#### Scenario: Native amount plus fee
- **WHEN** a transfer, wrap or swap spends the native coin and the balance covers the amount but not the amount plus the fee
- **THEN** the card says what is left is too little for network fees and shows both figures

#### Scenario: Warned before pressing the button
- **WHEN** a connected wallet's balance is too low for a card that has not been executed
- **THEN** the card shows the explanation at once and its execute and retry buttons are disabled
- **AND** the warning clears by itself after the wallet is topped up and the page regains focus

#### Scenario: Balances unreadable
- **WHEN** the network's endpoint cannot be reached for the balance check
- **THEN** the card stays usable and the wallet makes the final decision

### Requirement: Execution progress
The system SHALL show what is happening while an action runs: waiting for the user to confirm in the wallet, and then waiting for the transaction to be mined, disabling the action button meanwhile.

#### Scenario: Running a swap
- **WHEN** the user presses the swap button
- **THEN** the button area shows messages such as "Confirm swap in wallet…" and then "Waiting for confirmation…", and cannot be pressed again

### Requirement: Risk acknowledgement
The system SHALL require the user to tick "I understand the risks above" before executing a card that carries any high-severity flag.

#### Scenario: High-risk card
- **WHEN** a card has a high-severity flag
- **THEN** its action button stays disabled until the box is ticked

### Requirement: Token approvals
The system SHALL, before selling an ERC-20 token that the swap router is not yet allowed to spend, send a separate approval for exactly the amount being swapped, wait for it to be mined, and then send the swap. It SHALL skip the approval when the allowance is already enough.

#### Scenario: First swap of a token
- **WHEN** the user executes a swap of USDC for ETH with no existing allowance
- **THEN** an approval for the swap amount is requested first, then the swap

#### Scenario: Allowance already sufficient
- **WHEN** the router is already allowed to spend at least the swap amount
- **THEN** only the swap is requested

#### Scenario: Approval is never unlimited and goes only to the router
- **WHEN** an approval is requested
- **THEN** it is for exactly the swap amount, never an unlimited amount
- **AND** the spender is the swap router configured for the card's network, never an address taken from the user's message or the model

### Requirement: Success
The system SHALL replace the action button with a "confirmed" chip (for example "Transfer confirmed") when the transfer, swap or wrap is mined successfully.

#### Scenario: Confirmed
- **WHEN** the transaction is mined successfully
- **THEN** the button is replaced by a green chip and no execute control remains

### Requirement: Failure before anything was sent
The system SHALL, when execution fails before the transfer, swap or wrap transaction is sent (the user rejects, funds are insufficient, the wallet disconnects, the network cannot be switched), show the reason and a Retry button, and the card SHALL stay executable.

#### Scenario: Insufficient funds
- **WHEN** the wallet reports insufficient funds
- **THEN** the card shows "Insufficient funds: your balance doesn't cover the amount plus network fees." and a Retry button

#### Scenario: Approval sent, swap rejected
- **WHEN** the approval is mined but the user rejects the swap
- **THEN** the card shows the rejection with Retry, and the approval does not lock the card

### Requirement: The card locks once its transaction is sent
The system SHALL never offer to execute a card again once its transfer, swap or wrap transaction has been sent, whether it succeeded, is pending, or was mined and reverted, including after a reload or returning to the conversation. A reverted transaction SHALL show its reason, note that the card cannot be used again, and suggest asking for a new one.

#### Scenario: Reverted on-chain
- **WHEN** the transaction is mined but reverts
- **THEN** the card shows the failure reason and "This transaction was sent, so this card can't be used again.", with no Retry or execute button

#### Scenario: Returning later
- **WHEN** the user reloads or switches conversations and comes back
- **THEN** a confirmed or reverted card still shows its outcome and offers no execute button

#### Scenario: Pending after reload
- **WHEN** a sent transaction was still pending when the page reloaded
- **THEN** the card shows it as waiting and is settled when the transaction completes

### Requirement: All transactions are listed
The system SHALL list every transaction sent from a card, in the order sent, each labelled (such as "Approval" and "Swap") with a shortened hash that can be copied and opened in a block explorer.

#### Scenario: Approve then swap
- **WHEN** a swap needed an approval
- **THEN** the card lists both the "Approval" and the "Swap" transaction hashes

#### Scenario: Approval only
- **WHEN** only the approval was sent
- **THEN** the card lists the approval's hash and remains executable

### Requirement: Result of the transaction
The system SHALL show, once the main transaction is mined, a Result box with the user's balance before and after for the native coin and the tokens involved, each with its signed change, plus the network fee paid. It SHALL show the fee even when the transaction reverted, and SHALL show only the fee if balances cannot be read.

#### Scenario: Swap result
- **WHEN** a swap is confirmed
- **THEN** the card shows lines such as "ETH 5.8016 → 5.7916 (-0.01)" and "USDC 42.19 → 58.85 (+16.66)" and "Network fee paid"

#### Scenario: Balances unavailable
- **WHEN** historical balances cannot be read from the chain's data service
- **THEN** only the network fee paid is shown

### Requirement: The assistant remembers what was executed
The system SHALL save with the conversation each executed card's transactions (hashes and roles), status, failure reason, balance changes and fee, and SHALL give them to the assistant in later turns as facts. A transaction sent only as an approval SHALL be recorded as such.

#### Scenario: Asking about the hash
- **WHEN** the user later asks for the hash of the swap they executed
- **THEN** the assistant answers with the recorded approval and swap hashes

#### Scenario: Asking about the outcome
- **WHEN** the user asks what the swap did to their balances
- **THEN** the assistant answers from the recorded balance changes and fee

### Requirement: Clear failure reasons
The system SHALL explain failures in plain language, distinguishing a user rejection, insufficient funds, a token balance that is too low, a price that moved past the slippage limit, a lost wallet connection, a failed network switch, and an on-chain revert with its reason when one exists.

#### Scenario: Swap price moved
- **WHEN** a swap fails because the received amount would be below the minimum
- **THEN** the card says the price moved too much, the swap was cancelled to protect the user, and to get a fresh quote

#### Scenario: Contract gives no reason
- **WHEN** a transaction reverts without a reason
- **THEN** the message says it reverted on-chain and that the contract gave no reason

### Requirement: Older saved cards keep working
The system SHALL display and execute cards saved by earlier versions, filling in network details they lack.

#### Scenario: Old transfer card
- **WHEN** a saved transfer card lacks newer network details
- **THEN** it still shows correct explorer links and can be executed

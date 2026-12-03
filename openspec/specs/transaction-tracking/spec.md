# transaction-tracking Specification

## Purpose

Defines how transactions are watched until they finish: what gets tracked, the transactions sidebar, live card updates, and the notifications shown when a tracked transaction completes.

## Requirements

### Requirement: Transactions sent from cards are tracked
The system SHALL automatically track every transaction sent from a transfer, swap or wrap card, including approvals, until it is mined or given up on.

#### Scenario: Sending a transfer
- **WHEN** the user sends a transfer
- **THEN** it appears in the transactions sidebar as pending with a label such as "Send 10 USDC to 0xd8dA…6045"

### Requirement: Track a pending transaction on request
The system SHALL offer "Track this transaction" on a transaction-status card that is pending, and once tracked the card SHALL update live to its final status when the transaction completes.

#### Scenario: Pending transaction looked up
- **WHEN** the user looks up a pending transaction and presses "Track this transaction"
- **THEN** the card shows it is being tracked and flips to Success or Reverted when it completes

### Requirement: Transactions sidebar
The system SHALL provide a header button, with a badge counting pending transactions, that shows and hides a right-hand sidebar listing each tracked transaction with a status icon, label, network, time added, copyable and explorer-linked hash, and a control to stop tracking it, plus "Clear finished". On wide screens the sidebar SHALL sit beside the chat and keep the chat usable while open; on narrow screens it SHALL slide over the page and close when the backdrop or its close button is pressed.

#### Scenario: Reviewing transactions
- **WHEN** the user presses the transactions button
- **THEN** the sidebar opens on the right and each tracked transaction shows pending, confirmed, reverted or not found

#### Scenario: Hiding the sidebar
- **WHEN** the user presses the button again or the sidebar's close button
- **THEN** the sidebar closes and the chat uses the full width

#### Scenario: Clearing
- **WHEN** the user presses "Clear finished"
- **THEN** only pending transactions remain

#### Scenario: Nothing tracked
- **WHEN** no transactions are tracked
- **THEN** the sidebar explains that transfers sent and pending transactions tracked will show up there

### Requirement: Polling and persistence
The system SHALL check pending transactions about every five seconds only while any are pending, keep up to 50 tracked transactions in the browser, and resume watching pending ones after a reload.

#### Scenario: Reload while pending
- **WHEN** the page is reloaded with a pending tracked transaction
- **THEN** it is still tracked and resolves when mined

### Requirement: Giving up on unknown transactions
The system SHALL mark a tracked transaction "not found" if no data service knows it fifteen minutes after tracking began.

#### Scenario: Unknown hash
- **WHEN** a tracked transaction is still unknown after fifteen minutes
- **THEN** its status becomes "Not found" and the user is notified

### Requirement: Completion notifications
The system SHALL show a toast, with the transaction's hash, when a tracked transaction is confirmed, reverts or is not found, whichever conversation is open, dismissing itself after about eight seconds or when closed.

#### Scenario: Confirmation while elsewhere
- **WHEN** a tracked transaction confirms while another conversation is open
- **THEN** a "confirmed" toast appears with the hash and explorer link

### Requirement: Older saved entries
The system SHALL accept tracked transactions saved by earlier versions and upgrade them to the current form.

#### Scenario: Old entry
- **WHEN** a saved tracked transaction records only a chain key
- **THEN** it is shown with the full chain name and keeps being tracked

# conversation-chat Specification

## Purpose

Defines the chat experience itself: how a user sends a message, watches the reply arrive, and recovers when something goes wrong, including stopping, retrying, copying and editing.

## Requirements

### Requirement: Streamed replies with a typing indicator
The system SHALL stream the assistant's reply as it is produced and SHALL show a single typing indicator in the assistant's own message row, beside one avatar, until the reply's text begins to arrive.

#### Scenario: Reply is being prepared
- **WHEN** the user sends a message and no reply text has arrived yet
- **THEN** an assistant row with the avatar and an "Analyzing your request" indicator is shown, and no second assistant row appears

#### Scenario: Cards arrive before text
- **WHEN** a result card arrives before the reply's text
- **THEN** the indicator stays inside that same assistant message, under the card, until the text starts

### Requirement: Stop a reply in progress
The system SHALL replace the Send control with a Stop control while a reply is being generated, and SHALL keep any text already received when the user stops.

#### Scenario: User stops generation
- **WHEN** the user presses Stop during a reply
- **THEN** generation is cancelled, the partial reply remains, and the Send control returns

### Requirement: Retry a failed or unanswered turn
The system SHALL show a Retry control beside an error message, and for a user message that never received a reply, and retrying SHALL re-send that message without duplicating it.

#### Scenario: Request fails
- **WHEN** a request fails with an error
- **THEN** a friendly message appears with a Retry button, and pressing it re-sends the last message and replaces any partial reply

#### Scenario: Question left unanswered
- **WHEN** a saved conversation ends with a user message that has no reply
- **THEN** the message "This message didn't get a response." appears with a Retry button

### Requirement: Retry a valid reply
The system SHALL offer a Retry control on the latest assistant reply once it has finished, even if it succeeded, and SHALL replace that reply rather than add a second one. Older replies SHALL NOT offer Retry.

#### Scenario: Regenerating the latest reply
- **WHEN** the user presses Retry under the latest finished reply
- **THEN** that reply is replaced by a new one and the conversation still shows one reply for that question

#### Scenario: Older reply
- **WHEN** a conversation has several replies
- **THEN** only the latest reply shows Retry

### Requirement: Copy messages
The system SHALL provide a Copy control for every user message and every assistant text reply, copying the message's own text, and SHALL reveal these controls on hover or keyboard focus, or always on touch devices.

#### Scenario: Copy a reply
- **WHEN** the user presses Copy under an assistant reply
- **THEN** the reply's text is copied and the control's icon briefly changes to a checkmark

#### Scenario: Reply still streaming
- **WHEN** the latest reply is still being generated
- **THEN** its Copy and Retry controls are not shown

### Requirement: Edit the latest user message
The system SHALL let the user edit only their most recent message, and only while no reply is being generated. Saving SHALL replace that message and discard the reply and follow-up suggestions that came after it, then ask again.

#### Scenario: Editing and resending
- **WHEN** the user presses Edit on their latest message, changes the text and presses Enter or "Save & resend"
- **THEN** the message is replaced, the old reply is removed, and a new reply is generated

#### Scenario: Cancelling an edit
- **WHEN** the user presses Escape or Cancel while editing
- **THEN** the conversation is unchanged

#### Scenario: Older message
- **WHEN** the conversation has more than one user message
- **THEN** only the most recent one offers Edit

### Requirement: Follow-up suggestions
The system SHALL offer up to three short follow-up questions after a reply finishes, shown under the latest reply only, and pressing one SHALL send it as the user's next message. The system SHALL NOT delay the reply or block input while suggestions are prepared.

#### Scenario: Suggestions appear
- **WHEN** a reply finishes
- **THEN** within moments up to three suggestion chips appear under it, and the input stays usable meanwhile

#### Scenario: Using a suggestion
- **WHEN** the user presses a suggestion
- **THEN** it is sent as their message and the old suggestions disappear

#### Scenario: Suggestions unavailable
- **WHEN** suggestions cannot be produced
- **THEN** no suggestions are shown and no error is displayed

### Requirement: Formatted replies
The system SHALL render assistant text as formatted text (emphasis, lists, headings, code blocks, tables and links, with links opening in a new tab) and SHALL turn raw addresses and transaction hashes inside replies into address chips.

#### Scenario: Address in a reply
- **WHEN** a reply contains a full address or transaction hash, in backticks or plain text
- **THEN** it is shown as a shortened chip with a copy control, and an explorer link when the chain is known

### Requirement: Empty-state starters
The system SHALL show a welcome message and three example questions in an empty conversation, and pressing an example SHALL send it.

#### Scenario: New conversation
- **WHEN** the user opens a conversation with no messages
- **THEN** the welcome message and three clickable examples are shown

### Requirement: Friendly, non-leaking errors
The system SHALL present failures in plain language and SHALL NOT expose configuration names, keys or internal details to the user. A rejected or missing provider key SHALL show a generic "unavailable" message.

#### Scenario: Provider key problem
- **WHEN** the language model provider rejects the key or no key is configured
- **THEN** the user sees "The assistant is unavailable right now. Please try again later." and no key or setting names

#### Scenario: Rate limiting and outages
- **WHEN** the provider is rate limiting or temporarily down
- **THEN** the user sees a message saying so and to try again shortly

#### Scenario: No connection
- **WHEN** the browser cannot reach the app's server
- **THEN** the user sees "Couldn't reach the server. Check your connection and try again."

### Requirement: Replies never invent on-chain data
The system SHALL ground statements about balances, prices and transactions in lookup results it was given, SHALL keep replies short when a card already shows the data, and SHALL say it could not fetch something rather than guess. It SHALL NOT claim it is unable to look up something the app supports (balances, transaction status, token information, prices, ENS names); when no lookup ran for a message, it SHALL offer the lookup instead of saying it cannot.

#### Scenario: Lookup result available
- **WHEN** a card shows a lookup result
- **THEN** the written reply adds at most a couple of sentences of context and does not repeat the card's fields

#### Scenario: Lookup failed
- **WHEN** the live lookup fails
- **THEN** the reply says it failed and suggests trying again, without stating any figures

#### Scenario: No lookup ran
- **WHEN** a connected user asks something such as "my address" and no balance lookup ran
- **THEN** the reply does not say it cannot look up balances, and offers to check that address's balance, without stating any balance

#### Scenario: Any address, not only the connected one
- **WHEN** a user gives an address or ENS name that is not their connected wallet and no balance lookup ran
- **THEN** the reply offers to check that address's balance, and never implies lookups work only for the connected wallet

### Requirement: The models in use are shown
The system SHALL show which model answers: a badge in the page header naming every model in use (the one that reads the request, the one that writes the reply, and the ones that write titles and suggestions), and under each reply the models that produced it. Every model SHALL be named even when several jobs share one, and a job with no model configured SHALL show the default model. Names SHALL be readable (for example "Claude Opus 5.5") and fall back to the model ID when no readable name is known. The interface SHALL NOT let the user change the model.

#### Scenario: Header badge
- **WHEN** the page is open
- **THEN** the header names every model in use, grouped by job, even when they are all the same

#### Scenario: Caption under a reply
- **WHEN** a reply is finished
- **THEN** a caption under it names the models that read the request and wrote it

#### Scenario: Configuration changes later
- **WHEN** the configured model changes after a reply was written
- **THEN** that reply's caption still shows the models that actually produced it

#### Scenario: Older saved replies
- **WHEN** a conversation saved before this feature is reopened
- **THEN** its replies show no caption and nothing breaks

#### Scenario: Unknown model
- **WHEN** the configured model has no readable name
- **THEN** its ID is shown as is

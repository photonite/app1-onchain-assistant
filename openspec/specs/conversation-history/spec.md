# conversation-history Specification

## Purpose

Defines how conversations are saved in the user's browser, listed in the history panel, titled, switched between and deleted, including replies that finish while another conversation is open.

## Requirements

### Requirement: Conversations are saved in the browser
The system SHALL save each conversation, including its result cards and executed-transaction records, in the user's browser local storage and SHALL NOT send saved history to any server beyond the current conversation's messages needed to answer.

#### Scenario: Reload
- **WHEN** the user reloads the page
- **THEN** their conversations are still listed and the one they last had open is reopened if it still exists, otherwise a new chat opens

#### Scenario: Saved when a reply settles
- **WHEN** a reply finishes or fails
- **THEN** the conversation is saved, without saving on every streamed fragment

### Requirement: History panel
The system SHALL show a left panel with a New chat button and the saved conversations, newest first, each with its title and a relative time, highlighting the open one. Merely viewing a conversation SHALL NOT change its position.

#### Scenario: Opening a conversation
- **WHEN** the user selects a conversation in the panel
- **THEN** it opens with all its messages and cards

#### Scenario: Small screens
- **WHEN** the screen is narrow
- **THEN** the panel is a slide-over drawer opened from a button in the header, and it closes after a choice

#### Scenario: Empty history
- **WHEN** no conversations exist
- **THEN** the panel says "No conversations yet."

### Requirement: AI-written titles
The system SHALL title each conversation with a short (2 to 6 words, at most 40 characters) summary of its first message, in the message's own language and without raw addresses or hashes. Until the title arrives the system SHALL show the first message shortened to 48 characters.

#### Scenario: New conversation titled
- **WHEN** the first reply of a conversation finishes
- **THEN** its placeholder title is replaced by a short AI-written title without reordering the list

#### Scenario: First message edited
- **WHEN** the user edits the first message of a conversation
- **THEN** the title is regenerated to match the new message

#### Scenario: Older conversations
- **WHEN** the app loads and some saved conversations lack an AI title
- **THEN** they are titled once, one at a time

#### Scenario: Titling fails
- **WHEN** a title cannot be produced
- **THEN** the placeholder title stays

### Requirement: Delete with confirmation
The system SHALL let the user delete one conversation or all conversations, and SHALL require explicit confirmation in a dialog that names what will be removed and states it cannot be undone. The dialog SHALL default to Cancel.

#### Scenario: Deleting one
- **WHEN** the user presses the delete icon on a conversation and confirms
- **THEN** only that conversation is removed

#### Scenario: Cancelling
- **WHEN** the user cancels, presses Escape or clicks outside the dialog
- **THEN** nothing is deleted

#### Scenario: Deleting everything
- **WHEN** the user chooses "Delete all conversations" and confirms
- **THEN** every conversation, including the one open, is removed and a new empty chat opens

#### Scenario: Deleting the open conversation
- **WHEN** the user deletes the conversation they are viewing
- **THEN** it does not reappear and a new empty chat opens

### Requirement: Replies finish in the background
The system SHALL keep generating a reply when the user switches to another conversation, SHALL save the finished reply to the conversation it belongs to, and SHALL mark that conversation in the panel as generating until done.

#### Scenario: Switching away mid-reply
- **WHEN** the user switches conversations while a reply is generating
- **THEN** the panel shows "Generating…" on the original conversation, and when they return the full reply is there

#### Scenario: Deleting a generating conversation
- **WHEN** the user deletes a conversation that is still generating
- **THEN** generation is cancelled and the conversation stays deleted

### Requirement: Storage limits and multiple tabs
The system SHALL drop the oldest conversations when browser storage is full, and SHALL keep the list in sync across open tabs.

#### Scenario: Storage full
- **WHEN** saving fails because storage is full
- **THEN** the oldest conversations are removed until the save fits

#### Scenario: Second tab
- **WHEN** a conversation changes in one tab
- **THEN** another open tab shows the updated list

# Spec Delta

## MODIFIED Requirements

### Requirement: Experimental-use disclaimer
The system SHALL show a persistent, non-dismissible notice in a footer below the chat on every screen size stating that this is an experiment, is not audited, should not be used with real funds, and that transactions should be double-checked in the wallet, with a link to the full disclaimer (DISCLAIMER.md).

#### Scenario: Notice always visible
- **WHEN** the user opens the app in any conversation, in light or dark theme
- **THEN** the notice is shown in the footer below the chat input and cannot be closed

## ADDED Requirements

### Requirement: Author credit
The system SHALL credit the author, Alaa Saleh, in the footer, with labelled links to the author's GitHub and LinkedIn that open in a new tab.

#### Scenario: Wide screen
- **WHEN** the page is wide
- **THEN** the credit sits beside the notice

#### Scenario: Phone width
- **WHEN** the screen is narrow
- **THEN** the credit is stacked below the notice without sideways scrolling

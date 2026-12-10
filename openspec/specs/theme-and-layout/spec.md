# theme-and-layout Specification

## Purpose

Defines the app's light and dark themes, how the theme is chosen and remembered, and how the page layout adapts to narrower screens.

## Requirements

### Requirement: Light and dark themes
The system SHALL provide a light and a dark theme with readable contrast for text, cards, status colors and risk flags in both, and a header control to switch between them.

#### Scenario: Toggling
- **WHEN** the user presses the theme control
- **THEN** the whole app switches theme immediately and the control shows the opposite theme's icon

### Requirement: Initial theme and persistence
The system SHALL start in the user's saved theme, or their system's light or dark preference if none is saved, apply it before the page first paints so there is no flash of the wrong theme, and remember a choice made by the user in the browser.

#### Scenario: Returning user
- **WHEN** the user previously chose light and reloads the page
- **THEN** the page loads in light with no flash of dark

#### Scenario: First visit
- **WHEN** the user has no saved choice
- **THEN** the theme follows their system preference

### Requirement: Page structure
The system SHALL show a full-width header (logo and name, transactions control, theme control, wallet control) across the top, and below it a split with the history panel on the left, the main chat area, and an optional transactions sidebar on the right; the main chat area has a centered chat column with a message list and an input pinned at the bottom, and SHALL set the page title to "Onchain Assistant".

#### Scenario: Desktop layout
- **WHEN** the page is wide
- **THEN** the history panel is always visible beside the chat column

### Requirement: Narrow screens
The system SHALL turn the history panel into a slide-over drawer opened from a header button on narrow screens, and SHALL hide the header's list of supported networks below the small breakpoint.

#### Scenario: Phone width
- **WHEN** the screen is narrow
- **THEN** a button opens the history drawer, and choosing a conversation closes it

### Requirement: Long values wrap
The system SHALL wrap long unbroken text such as addresses and hashes inside messages and cards instead of overflowing, and SHALL let code blocks and tables scroll sideways instead of widening the page.

#### Scenario: Long address in a suggestion
- **WHEN** an example question contains a full address
- **THEN** it wraps within its box

### Requirement: Experimental-use disclaimer
The system SHALL show a persistent, non-dismissible notice in a footer below the chat on every screen size stating that this is an experiment, is not audited, should not be used with real funds, and that transactions should be double-checked in the wallet, with a link to the full disclaimer (DISCLAIMER.md).

#### Scenario: Notice always visible
- **WHEN** the user opens the app in any conversation, in light or dark theme
- **THEN** the notice is shown in the footer below the chat input and cannot be closed

### Requirement: Author credit
The system SHALL credit the author, Alaa Saleh, in the footer, with labelled links to the author's GitHub and LinkedIn that open in a new tab.

#### Scenario: Wide screen
- **WHEN** the page is wide
- **THEN** the credit sits beside the notice

#### Scenario: Phone width
- **WHEN** the screen is narrow
- **THEN** the credit is stacked below the notice without sideways scrolling

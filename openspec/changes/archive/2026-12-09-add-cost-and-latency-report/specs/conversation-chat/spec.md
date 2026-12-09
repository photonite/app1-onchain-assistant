# Spec Delta

## ADDED Requirements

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

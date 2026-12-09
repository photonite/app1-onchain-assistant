# cost-reporting Specification

## Purpose

Defines how the assistant's model use is configured and measured, so cost, latency and the choice of model can be reported with a method anyone can repeat.

## Requirements

### Requirement: The model is set by the server environment only
The system SHALL read the model used for replies, titles and suggestions from a server environment variable, and SHALL allow a separate optional variable for the intent-extraction call, which defaults to the first. When neither is set it SHALL use the current default model. The model SHALL NOT be chosen by anything in a request.

#### Scenario: Defaults
- **WHEN** no model variable is set
- **THEN** every model call uses the default model

#### Scenario: Extraction override
- **WHEN** the extraction variable is set to a different model
- **THEN** only intent extraction uses it and the written reply keeps using the main model

#### Scenario: Request cannot choose a model
- **WHEN** a request body names a model
- **THEN** it is ignored

#### Scenario: Model-specific settings
- **WHEN** a call uses a model that rejects sampling settings
- **THEN** those settings are left out for that call only

### Requirement: Every model call can be logged without content
The system SHALL, when a log destination is configured, write one line per model call with: the call kind (extraction, reply, title, suggestions), model, conversation ID, turn ID, input, output, cached-read and cached-write tokens, cost in US dollars, latency, time to first token for streamed replies, and status (ok, error or aborted). A line SHALL NOT contain message text, addresses, transaction hashes or the API key. Logging SHALL be off when no destination is configured and SHALL work whether or not usage limits are enabled.

#### Scenario: Normal call
- **WHEN** a model call finishes with logging on
- **THEN** one line records its kind, model, token counts by type, cost and latency

#### Scenario: Failed or stopped call
- **WHEN** a call fails or the user stops the reply
- **THEN** a line is still written with that status and whatever usage was reported

#### Scenario: No content
- **WHEN** any line is written
- **THEN** it contains no part of the user's message, the reply, an address or a hash

#### Scenario: Logging failure
- **WHEN** the log destination cannot be written
- **THEN** the user's request is unaffected

#### Scenario: Limits off
- **WHEN** usage limits are turned off
- **THEN** calls are still logged

### Requirement: Cost comes from a dated price table
The system SHALL compute a call's cost from a price table that records its date and source and prices input, output, cache reads and cache writes separately. For a model not in the table the cost SHALL be recorded as unknown and SHALL NOT be estimated.

#### Scenario: Cached tokens
- **WHEN** a call reads tokens from the prompt cache
- **THEN** those tokens are priced at the cache-read rate, not the full input rate

#### Scenario: Unknown model
- **WHEN** a call uses a model missing from the table
- **THEN** its cost is unknown and the report flags it

### Requirement: A turn's calls are grouped under a conversation
The system SHALL tag the calls for one user message (extraction, reply, suggestions, and the title when generated) with the same conversation ID and turn ID, and SHALL write one summary line per turn with stage timings: intent extraction, validation and on-chain lookup, time to first token and total reply time.

#### Scenario: Cost of a turn
- **WHEN** the lines for one turn are added together
- **THEN** the total is the turn's cost, including the title and suggestion calls that followed it

#### Scenario: Cost of a conversation
- **WHEN** the lines for one conversation are added together
- **THEN** the total is the conversation's cost

### Requirement: A reproducible report is written into the README
The project SHALL provide a scripted demo conversation and a command that turns the collected logs and the model comparison into Markdown tables, written between markers in the README. The tables SHALL show, per call kind, cost, tokens and p50 and p95 latency; cost per conversation; the worst-case spend per visitor under the free-tier limits, both as a bound from the token cap and as an expectation from measured turns; and the model comparison. Each table SHALL state the date, the models and the number of runs. When no measurement exists the section SHALL say so and SHALL NOT show invented numbers.

#### Scenario: Report from logs
- **WHEN** the report command is run on collected logs
- **THEN** the README's marked section is replaced with tables computed only from those logs

#### Scenario: Nothing measured yet
- **WHEN** no logs exist
- **THEN** the section states that nothing has been measured and how to measure

#### Scenario: Measuring costs money
- **WHEN** the demo conversation or the model comparison is run
- **THEN** it makes real model calls and is started only on request, never by tests or continuous integration

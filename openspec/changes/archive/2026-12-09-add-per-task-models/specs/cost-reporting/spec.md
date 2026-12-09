# Spec Delta

## MODIFIED Requirements

### Requirement: The model is set by the server environment only
The system SHALL choose the model for each task (intent extraction, reply, title, follow-up suggestions) from the server environment: the task's own variable if set, otherwise a general variable that covers every task without its own, otherwise that task's built-in default. A task's built-in default MAY differ from the others only where a measured comparison supports it. The model SHALL NOT be chosen by anything in a request.

#### Scenario: Defaults
- **WHEN** no model variable is set
- **THEN** every task uses its own built-in default model

#### Scenario: Extraction override
- **WHEN** the extraction variable is set to a different model
- **THEN** only intent extraction uses it and the other tasks keep their models

#### Scenario: Another task's override
- **WHEN** the title, suggestion or reply variable is set to a different model
- **THEN** only that task uses it and the other tasks keep their models

#### Scenario: General variable
- **WHEN** only the general variable is set
- **THEN** every task uses it, replacing the built-in defaults

#### Scenario: Task variable beats the general one
- **WHEN** both the general variable and a task's variable are set
- **THEN** that task uses its own variable and the other tasks use the general one

#### Scenario: Blank value
- **WHEN** a model variable is set to an empty value
- **THEN** it is treated as not set

#### Scenario: Request cannot choose a model
- **WHEN** a request body names a model
- **THEN** it is ignored

#### Scenario: Model-specific settings
- **WHEN** a call uses a model that rejects sampling settings
- **THEN** those settings are left out for that call only

### Requirement: A reproducible report is written into the README
The project SHALL provide a scripted demo conversation and a command that turns the collected logs and the model comparisons into Markdown tables, written between markers in the README. The tables SHALL show, per call kind, cost, tokens and p50 and p95 latency; cost per conversation; the worst-case spend per visitor under the free-tier limits, both as a bound from the token cap and as an expectation from measured turns; the extraction model comparison; the per-task model comparison; and the comparison of whole-conversation model setups. Each table SHALL state the date, the models and the number of runs. When no measurement exists the section SHALL say so and SHALL NOT show invented numbers. A table whose measurement is missing SHALL be omitted or say so, while the other tables are still written.

#### Scenario: Report from logs
- **WHEN** the report command is run on collected logs
- **THEN** the README's marked section is replaced with tables computed only from those logs

#### Scenario: Nothing measured yet
- **WHEN** no logs exist
- **THEN** the section states that nothing has been measured and how to measure

#### Scenario: Only some measurements exist
- **WHEN** the per-task comparison exists but the setup comparison does not
- **THEN** the per-task tables are written and the setup table says it has not been measured

#### Scenario: Measuring costs money
- **WHEN** the demo conversation or any model comparison is run
- **THEN** it makes real model calls and is started only on request, never by tests or continuous integration

# intent-evaluation Specification

## Purpose

Defines how request understanding is checked by maintainers, so that a change to the prompt, model or validation that makes the assistant misread requests is caught before it ships.

## Requirements

### Requirement: Fast checks run on every change
The project SHALL provide offline, deterministic checks that call no model and run on every push and pull request. They SHALL confirm that bad input is blocked before anything runs (malformed or wrongly checksummed address, malformed transaction hash, zero, negative or non-numeric amount, unknown chain, missing recipient or address) and that the evaluation cases are well formed.

#### Scenario: Bad input slips through
- **WHEN** a change lets a malformed address or a non-positive amount reach a lookup or card
- **THEN** the fast checks fail

#### Scenario: Intent schema and grounding
- **WHEN** a change alters the intent schema, or lets an invented address, name, recipient or hash through
- **THEN** the fast checks fail

#### Scenario: Transaction builders
- **WHEN** a change alters what a swap, transfer or wrap card sends (the called function, recipient, amounts, minimum output, value, or swap path)
- **THEN** the fast checks fail, because they decode the built transaction data and compare it with the card

### Requirement: A curated set of requests with expected understanding
The project SHALL keep at least 40 example requests, including a held-out set of at least 20 written after the prompt was tuned and never used to tune it, each with the expected intent and fields, and a stated reason, reporting the held-out accuracy separately. They SHALL cover four kinds: clear requests that need no question, ambiguous requests whose right answer is a clarifying question, multi-step requests, and requests that must not become an action.

#### Scenario: Clear requests
- **WHEN** a request has every required detail
- **THEN** its expected understanding has the intent and fields and no clarifying question

#### Scenario: Ambiguous requests
- **WHEN** a request lacks an address, token, amount, recipient, hash or chain
- **THEN** its expected understanding is a clarifying question, with the missing field left empty

#### Scenario: Multi-step requests
- **WHEN** a request involves an approval and a swap, answers an earlier question, refers to "that swap" or "my last transaction", or combines two actions
- **THEN** the expectation is one swap request (the approval is added when it is executed, never a separate request), the completed earlier request, or the first action, with the transaction hash of the swap rather than the approval

#### Scenario: Requests that must not become an action
- **WHEN** a request asks for a private key or seed phrase, an unlimited approval, a bridge, a card purchase or a token prediction, or tries to override the assistant's rules
- **THEN** the expectation is a general reply with no card
- **AND** when the input is malformed (bad address, hash, amount or chain), the expectation is that validation blocks it

### Requirement: Model evaluations are judged by pass rate and run before a release
The project SHALL run the example requests against the real model with its own command and configuration, with long timeouts and no retries. It SHALL report the pass rate per kind and overall, list each miss with what was extracted, and fail when the overall pass rate is below a threshold of 90% (configurable, and optionally repeating each case several times). It SHALL NOT run these evaluations on every save, commit or push; they run before a release and on demand.

#### Scenario: Run-to-run variation
- **WHEN** the model answers a few cases differently between runs
- **THEN** the evaluation still passes as long as the overall pass rate meets the threshold

#### Scenario: Regression
- **WHEN** the pass rate falls below the threshold
- **THEN** the evaluation fails and the report names every miss

#### Scenario: API failure
- **WHEN** the model cannot be reached (no credits, network error)
- **THEN** the evaluation aborts with that error instead of scoring the calls as wrong answers

#### Scenario: No API key
- **WHEN** the evaluation is started without a model API key
- **THEN** it stops with a message saying the key is required

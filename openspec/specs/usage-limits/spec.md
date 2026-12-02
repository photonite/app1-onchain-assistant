# usage-limits Specification

## Purpose

Defines the free-tier allowance that lets new users try the assistant while capping what each visitor can spend, per IP address and per connected wallet.

## Requirements

### Requirement: Daily allowance per IP address and wallet
The system SHALL give each client IP address, and each connected wallet address when one is sent, a daily allowance of chat requests and of model tokens, defaulting to 15 requests and 100,000 tokens and changeable through configuration. A request SHALL be refused when either its IP address or its wallet has used up either part of the allowance.

#### Scenario: Window length
- **WHEN** a shared store is configured
- **THEN** the allowance resets at the start of each UTC day
- **AND** without a shared store it resets 24 hours after the caller's first use

#### Scenario: Request limit reached
- **WHEN** an IP address has already made its allowed number of chat requests in the window
- **THEN** the next chat request is refused with a "too many requests" status and a retry time, before any model is called

#### Scenario: Same wallet from another IP
- **WHEN** a wallet has used up its allowance and sends a request from a different IP address
- **THEN** the request is refused

#### Scenario: Other visitors unaffected
- **WHEN** one visitor has used up their allowance
- **THEN** other IP addresses and wallets can still chat

### Requirement: Token accounting
The system SHALL count the tokens used by the intent extraction and the written reply of each chat request, and by title, follow-up suggestion and extraction requests, against the caller's allowance as the model reports them, and SHALL count one request per chat request when it is accepted.

#### Scenario: Tokens exhausted
- **WHEN** a caller's counted tokens reach the daily token allowance
- **THEN** their next chat request is refused even if their request count is below the limit

### Requirement: Side features degrade quietly
The system SHALL skip the model calls for conversation titles and follow-up suggestions once the caller is over the allowance, without showing an error.

#### Scenario: Over the allowance
- **WHEN** a caller over their allowance finishes a reply
- **THEN** no suggestions or AI title are generated and the placeholder title stays

### Requirement: Friendly limit message
The system SHALL tell a refused user, in the chat, that today's free allowance is used up and roughly when it resets, without exposing identifiers or configuration.

#### Scenario: Refused message
- **WHEN** a chat request is refused for exceeding the allowance
- **THEN** the failed turn shows that the free allowance is used up and resets in about a number of hours, and the user can retry later

### Requirement: Storage and failure behavior
The system SHALL keep usage counters in a shared Upstash Redis store (using @upstash/ratelimit) when one is configured and otherwise in server memory, SHALL store IP addresses only as hashes, SHALL NOT block users when the store is unavailable, and SHALL let operators turn the limits off.

#### Scenario: Store outage
- **WHEN** the shared store cannot be reached
- **THEN** the failure is logged and the request is allowed

#### Scenario: Limits disabled
- **WHEN** the operator turns the limits off
- **THEN** no request is refused for usage

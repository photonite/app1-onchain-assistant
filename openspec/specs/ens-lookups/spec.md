# ens-lookups Specification

## Purpose

Defines ENS name handling: looking a name up to find its address, looking an address up to find its name, and using names in place of addresses anywhere the assistant accepts one.

## Requirements

### Requirement: Name to address lookup
The system SHALL resolve an ENS name (including subnames such as jesse.base.eth and claimed DNS names) to its address and show it on an ENS card with the name, the address, the avatar when one is set, and the public profile records that exist: about, website, X/Twitter and GitHub.

#### Scenario: Registered name
- **WHEN** the user asks for the address of vitalik.eth
- **THEN** an ENS card shows the name, its address with copy and explorer controls, the avatar and the profile records

#### Scenario: Name not registered
- **WHEN** a name has no address
- **THEN** no card is shown and the reply says it could not find an address for that name

#### Scenario: Invalid name
- **WHEN** the text is not a valid ENS name
- **THEN** the reply says it is not a valid ENS name

### Requirement: Address to name lookup
The system SHALL find an address's primary ENS name and SHALL mark it Verified only when that name resolves back to the same address. An unverified name SHALL be shown with a warning, and its profile records SHALL NOT be shown.

#### Scenario: Verified primary name
- **WHEN** the user asks who owns an address that has a matching primary name
- **THEN** the card shows the name with a "Verified" badge and its profile

#### Scenario: Unverified name
- **WHEN** an address's reverse name does not resolve back to it
- **THEN** the card shows an "Unverified" badge and a warning not to rely on it

#### Scenario: No name
- **WHEN** an address has no primary name
- **THEN** the card says "No primary ENS name is set for this address"

### Requirement: Your own ENS name
The system SHALL answer "what is my ENS name?" using the connected wallet's address, regardless of which network the wallet is on, and SHALL ask the user to connect a wallet if none is connected.

#### Scenario: Connected on another network
- **WHEN** a user connected on Base asks for their ENS name
- **THEN** the lookup is done for their address and the ENS card is shown

#### Scenario: No wallet
- **WHEN** no wallet is connected
- **THEN** the reply asks them to connect one or give a name or address

### Requirement: Names in place of addresses
The system SHALL accept an ENS name wherever an address is accepted, for balance lookups and transfer recipients, resolve it before anything else happens, and show the name beside the resolved address on the resulting card.

#### Scenario: Balance by name
- **WHEN** the user asks for the balance of vitalik.eth on Base
- **THEN** the balance card shows the resolved address with "vitalik.eth" beside it

#### Scenario: Transfer to a name
- **WHEN** the user asks to send ETH to vitalik.eth
- **THEN** the transfer card shows the resolved address and the name, with a flag "Resolved from vitalik.eth" telling the user to check it is the address they mean

#### Scenario: Name cannot be resolved
- **WHEN** a name in a request cannot be resolved
- **THEN** the reply says so and no card is prepared

### Requirement: Look-alike names are flagged
The system SHALL add a warning flag to a transfer whose recipient name contains non-ASCII characters, because look-alike characters are used to impersonate others.

#### Scenario: Special characters
- **WHEN** a transfer recipient name contains non-ASCII characters
- **THEN** the card shows the flag "Name has special characters" advising the user to double-check the address

### Requirement: Profile links are safe
The system SHALL turn profile records into links only when they are real web addresses or handles, and SHALL show anything else as plain text.

#### Scenario: Website record
- **WHEN** a name's website record is a bare domain such as "jesse.xyz"
- **THEN** it is shown as a link to https://jesse.xyz

#### Scenario: Script-like record
- **WHEN** a website record is not a web address
- **THEN** it is shown as plain, unlinked text

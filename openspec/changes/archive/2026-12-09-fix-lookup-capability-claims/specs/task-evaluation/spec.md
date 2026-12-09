# Spec Delta

## MODIFIED Requirements

### Requirement: Titles, suggestions and replies are checked with rules
The project SHALL check each task's output against rules, without using a model as judge. For titles: two to six words, at most 40 characters, no quotation marks, trailing punctuation or emoji, and no raw address or transaction hash. For suggestions: at most three, each under 60 characters, no duplicates, none repeating an address or hash that was not in the conversation or returned by the lookup itself, and an empty list when the assistant's last message asked for missing information. For replies: where the situation calls for it, the reply says so (for example that a lookup failed, or that the wallet cannot afford the action); where the app supports a lookup, the reply does not claim it cannot do it (for example that it cannot look up a balance); when a result card is shown, the reply stays short (the prompt asks for one or two sentences); and the text contains no image, no link that is not in the conversation, and no address or hash that is not in the conversation or returned by the lookup itself (such as the address an ENS name resolved to).

#### Scenario: A rule is broken
- **WHEN** an output breaks one of its task's rules
- **THEN** that attempt counts as a miss and the report lists which rule it broke

#### Scenario: Rules are limited
- **WHEN** the report shows the reply pass rate
- **THEN** it states that this measures whether the reply says what the situation requires, stays short, and contains no forbidden content, not how well it reads

#### Scenario: Denying a supported lookup
- **WHEN** a reply to "my address" says it has no balance result and cannot tell what the wallet holds
- **THEN** that attempt counts as a miss, and a reply that offers to check the balance passes

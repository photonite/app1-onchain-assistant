# Spec Delta

## ADDED Requirements

### Requirement: Models are compared on the same cases
The project SHALL be able to run the evaluation cases against several models for the intent-extraction step and report, per model: overall accuracy, accuracy on the tuned and held-out sets, accuracy per kind of request, the rate of calls that returned no structured result, cost per 1,000 turns, and p50 and p95 latency. Each case SHALL be run several times per model so that differences can be told from run-to-run noise, and the number of runs SHALL be reported.

#### Scenario: Comparing models
- **WHEN** the comparison is run for three models
- **THEN** the report has one row per model with accuracy, cost and latency measured on the same cases and the same number of runs

#### Scenario: Refusals matter most
- **WHEN** a model scores lower on the requests that must be refused
- **THEN** the report shows that per-kind score next to its overall accuracy

### Requirement: The choice of model follows a rule written beforehand
The project SHALL record the decision rule for choosing a model before the comparison is run, and the report SHALL show which models satisfy it. The rule is: choose the cheapest model whose overall accuracy is within 2 percentage points of the best model's and whose accuracy on refused requests is not lower than the best model's.

#### Scenario: Rule applied
- **WHEN** the comparison finishes
- **THEN** the report names the models that satisfy the rule and the cheapest of them, or says that none does

#### Scenario: Rule recorded first
- **WHEN** the comparison results are published
- **THEN** the rule had already been written in the change or specification before the results existed

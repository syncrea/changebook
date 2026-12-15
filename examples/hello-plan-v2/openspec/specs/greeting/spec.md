## ADDED Requirements

### Requirement: Greet by name

`hello --name <name>` SHALL greet that name; without it, it SHALL greet the world.

#### Scenario: A name

- **WHEN** `hello --name Ada` runs
- **THEN** it prints `Hello, Ada`

#### Scenario: No name

- **WHEN** `hello` runs
- **THEN** it prints `Hello, world`

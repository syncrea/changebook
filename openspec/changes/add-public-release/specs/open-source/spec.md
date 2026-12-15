## ADDED Requirements

### Requirement: The project is licensed under Apache-2.0

The repository SHALL hold the Apache-2.0 licence in `LICENSE` and a `NOTICE` naming the project, its copyright holder
(syncrea GmbH) and where the third-party notices are; every `package.json` SHALL declare `Apache-2.0`.

#### Scenario: A stranger checks the licence

- **WHEN** someone opens the repository or runs `npm view` on any of its packages
- **THEN** they see Apache-2.0, and `LICENSE` and `NOTICE` are at the root

### Requirement: Every artifact carries its third-party notices

Each artifact SHALL ship the licences of the third-party code inside it: the CLI with `THIRD_PARTY_NOTICES.md` next to
its files, the web with its extracted licences, the image with `LICENSE`, `NOTICE` and the web's notices in `/app` and
the API's packages with their own licence files. A check SHALL fail when the committed CLI notices differ from a fresh
build, or when a shipped package has a licence outside the allowlist.

#### Scenario: A new dependency in the CLI

- **WHEN** a change bundles a new package into the CLI without regenerating the notices
- **THEN** the build's spec fails and names the missing package

#### Scenario: A licence nobody decided on

- **WHEN** a shipped package's licence is not on the allowlist
- **THEN** the notices script fails and names the package and its licence

### Requirement: The repository explains itself to strangers

The repository SHALL have a README for people new to changebook (what it is, for whom, a quick start), a
`CONTRIBUTING.md`, a `SECURITY.md` that states the supported model (one person, localhost or a private network, not
built to face the internet) and how to report a vulnerability privately, a code of conduct, issue and pull request
templates, and `AGENTS.md` as the instructions every coding agent reads, imported by `CLAUDE.md`.

#### Scenario: A contributor with another agent

- **WHEN** a contributor works on the repository with Codex or Copilot
- **THEN** their agent reads `AGENTS.md`, which holds the same conventions Claude Code reads through `CLAUDE.md`

### Requirement: Nothing private is published

The tree SHALL name no private host, address, registry or home path of the owner; a check SHALL fail when one appears
outside its allowlist of made-up test values. The public history SHALL start from the cleaned tree.

#### Scenario: A private host slips back in

- **WHEN** a change adds the owner's registry host to a document
- **THEN** `npm run check:private` and CI fail and name the file and line

## ADDED Requirements

### Requirement: Every pull request and push to main is checked

CI SHALL run, on every pull request and every push to `main`: lint, typecheck, tests, build, Prettier's check, the
OpenSpec validation, the private-details check, the end-to-end check, and the image's build and smoke check; and it SHALL
fail when the build changes a committed file (the CLI bundle and its notices).

#### Scenario: A pull request that forgot to rebuild the CLI

- **WHEN** a pull request changes the CLI's source but not `plugin/bin/changebook`
- **THEN** CI fails at the drift check and names the changed file

#### Scenario: A green pull request

- **WHEN** every check passes
- **THEN** the pull request shows one green status per job (checks, e2e, image)

### Requirement: CI is safe for contributions

CI SHALL run with a read-only token on pull requests, use actions pinned by commit hash, and never see a publishing
credential outside the release workflow.

#### Scenario: A pull request from a fork

- **WHEN** a fork opens a pull request
- **THEN** CI runs its checks with read-only permissions and no secrets

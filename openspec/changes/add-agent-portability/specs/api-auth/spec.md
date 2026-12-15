## ADDED Requirements

### Requirement: One-time login codes

`POST /api/login-codes`, with a bearer token, SHALL return a code of 32 random bytes that is valid for 60 seconds and
for one use, kept only in memory. `POST /api/session` with `{ "code": <code> }` SHALL start a session as a passphrase
login does. A used, expired or unknown code SHALL be refused with the same 401 as a wrong passphrase, and counted by the
login rate limit.

#### Scenario: A code used twice

- **WHEN** a browser exchanges a code and a second request presents the same code
- **THEN** the first gets a session, the second 401

#### Scenario: A code after a minute

- **WHEN** a code is presented 61 seconds after it was issued
- **THEN** the server answers 401

#### Scenario: A code without a token

- **WHEN** `POST /api/login-codes` is called with a session cookie or nothing
- **THEN** the server answers 401: only a CLI's token can ask for a code

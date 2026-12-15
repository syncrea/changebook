## ADDED Requirements

### Requirement: One passphrase, never stored

The server SHALL take its passphrase from `CHANGEBOOK_PASSPHRASE` or the file named by `CHANGEBOOK_PASSPHRASE_FILE`,
SHALL refuse to start without one or with one under 12 characters, and SHALL NOT write it, log it or put it into an
answer.

#### Scenario: A short passphrase

- **WHEN** the server starts with an 8-character passphrase
- **THEN** it exits with a message naming the minimum length and not the passphrase

### Requirement: The web logs in with a session cookie

`POST /api/session` with the right passphrase SHALL answer 204 and set an HttpOnly, SameSite=Strict
session cookie (with the `__Host-` prefix and Secure over HTTPS). The session SHALL last 30 days after its last use.
`DELETE /api/session` SHALL end it. A wrong passphrase SHALL answer 401 `wrong-passphrase`.

#### Scenario: Login over HTTPS behind the proxy

- **WHEN** the proxy forwards a login with `X-Forwarded-Proto: https` and the right passphrase
- **THEN** the answer sets `__Host-changebook_session` with `Secure; HttpOnly; SameSite=Strict; Path=/`

#### Scenario: A session unused for 31 days

- **WHEN** a request carries a session last used 31 days ago
- **THEN** the answer is 401 `unauthenticated`

### Requirement: Agents use named bearer tokens

`POST /api/tokens` with the right passphrase and a name SHALL answer a new token once; requests with
`Authorization: Bearer <token>` SHALL be authenticated as an agent of that name. Tokens SHALL be listed without
their value and revocable. Sessions and tokens SHALL be stored only as hashes.

#### Scenario: A revoked token

- **WHEN** a token is revoked and then used
- **THEN** the answer is 401 `unauthenticated`

#### Scenario: Nothing usable on disk

- **WHEN** `auth.json` is read after a login and a token
- **THEN** it holds neither the session's nor the token's value, only their hashes

### Requirement: Changing the passphrase ends every credential

Every session and token SHALL be bound to a fingerprint of the passphrase it was made with, and SHALL be refused
when the server runs with another passphrase.

#### Scenario: After a change of the passphrase

- **WHEN** the server restarts with a new passphrase
- **THEN** every earlier session and token answers 401 `unauthenticated`

### Requirement: Login is rate-limited

The server SHALL answer 429 `rate-limited` with `Retry-After` after 5 wrong passphrases from one client address in
15 minutes, and to every address for 15 minutes after 50 wrong passphrases in an hour. It SHALL take the client
address from the last `X-Forwarded-For` hop only when `CHANGEBOOK_TRUST_PROXY` is set.

#### Scenario: Guessing

- **WHEN** one address sends a sixth wrong passphrase within 15 minutes
- **THEN** the answer is 429 with `Retry-After`, even if the passphrase of that request is right

### Requirement: Cookie requests are protected against cross-site use

A request authenticated by cookie with a method other than GET or HEAD SHALL carry the header `X-Changebook: 1` and an
`Origin` equal to the server's own, or be refused with 403 `csrf`. Requests with a bearer token SHALL NOT need them.

#### Scenario: A form from another site

- **WHEN** a POST with the session cookie arrives without `X-Changebook`
- **THEN** the answer is 403 `csrf` and nothing changes

### Requirement: Everything but health, meta and login needs a credential

Every route under `/api` except `GET /api/health`, `GET /api/meta`, `POST /api/session` and `POST /api/tokens` SHALL
answer 401 `unauthenticated` without a valid session or token. `GET /api/meta` is open because the CLI checks the API
version before it has a token; it names only versions, formats and limits. The web's files SHALL be served without
one.

#### Scenario: Listing without login

- **WHEN** `GET /api/bundles` arrives without cookie or token
- **THEN** the answer is 401 `unauthenticated`

#### Scenario: The CLI checks the API version first

- **WHEN** `GET /api/meta` arrives without cookie or token
- **THEN** the answer is 200 with the API version, the formats and the limits

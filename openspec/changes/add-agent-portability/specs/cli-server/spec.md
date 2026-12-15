## MODIFIED Requirements

### Requirement: Credentials come from the environment or from login

With `CHANGEBOOK_URL` and `CHANGEBOOK_PASSPHRASE` set and no stored token for that server, the first command that needs
the server SHALL exchange the passphrase for a token named `<user>@<host>` and store the server, the token and the
name in `$XDG_CONFIG_HOME/changebook/credentials.json` with mode 0600; a refused stored token SHALL be replaced the same
way once. `changebook login [--server <url>] [--name <name>]` SHALL do the same with the passphrase read with hidden
input on stderr. `CHANGEBOOK_TOKEN` SHALL take precedence over both. Without `--server` and `CHANGEBOOK_URL`, the CLI
SHALL use the local server (`http://127.0.0.1:4380`, or the address `changebook serve` recorded in its data folder)
and that server's passphrase file, readable by the same user, in place of `CHANGEBOOK_PASSPHRASE`; when no local server
answers it SHALL exit 1 naming `changebook serve`. `logout` SHALL revoke the token in use
(`CHANGEBOOK_TOKEN`, else the stored one) with `DELETE /api/session` and remove a stored one.
Neither the passphrase nor the token SHALL be stored in clear (the token only in the 0600 file) or appear in any
output.

#### Scenario: An agent with the variables set

- **WHEN** an agent with `CHANGEBOOK_URL` and `CHANGEBOOK_PASSPHRASE` in its environment runs `changebook comments`
  for the first time
- **THEN** the credentials file holds the server, a token and the name `<user>@<host>`, has mode 0600, holds no
  passphrase, and the comments are printed

#### Scenario: The passphrase was changed on the server

- **WHEN** the stored token is refused and the environment holds the new passphrase
- **THEN** the CLI gets a new token once, stores it, and the command succeeds

#### Scenario: A wrong passphrase

- **WHEN** the server answers 401
- **THEN** the CLI says the passphrase was wrong and exits 3

#### Scenario: The local server, nothing set

- **WHEN** `changebook serve` runs and an agent without any changebook variable runs `changebook comments`
- **THEN** the CLI gets a token from the local server with its passphrase file, stores it, and prints the comments

#### Scenario: No server at all

- **WHEN** nothing is set and no local server is running
- **THEN** the command exits 1 with "no changebook server at http://127.0.0.1:4380 — start one with changebook serve"

### Requirement: The CLI matches its plugin and the server

The CLI SHALL be the same file in the plugin and in the npm package, with the product's version. Before its first call
to a server in a run it SHALL read the server's API version and bundle formats and refuse to go on, exit 1, when it does
not speak that API version or the server does not read its format, naming `changebook self-update`.
`changebook self-update` SHALL update the CLI the way it was installed: through Claude Code's plugin commands when it
runs from a Claude Code plugin (printing them when Claude Code is not on the `PATH`), with `npm i -g` when it is a global
npm install, and otherwise print the update lines for npm, npx, Claude Code and `npx skills`.

#### Scenario: A server ahead of the plugin

- **WHEN** the server answers API version 2 and the CLI speaks version 1
- **THEN** every server command exits 1 with "update the plugin: changebook self-update" and sends nothing else

#### Scenario: An npm install updates itself

- **WHEN** `changebook self-update` runs from a global npm install
- **THEN** it runs `npm i -g @syncrea/changebook@latest` and reports the new version

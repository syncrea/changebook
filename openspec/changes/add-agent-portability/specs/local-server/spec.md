## ADDED Requirements

### Requirement: One command runs changebook locally

`changebook serve [--port <n>] [--host <addr>] [--data <dir>]` SHALL start the server and the web in one process from the
installed package, on `127.0.0.1:4380` with its data in `$XDG_DATA_HOME/changebook` (or the platform's equivalent)
unless told otherwise, print the URL, and stop cleanly on SIGINT or SIGTERM. A host other than loopback SHALL start
with a warning that names `SECURITY.md`.

#### Scenario: A first start

- **WHEN** someone runs `changebook serve` on a machine where changebook never ran
- **THEN** the data folder is created, the server answers `/api/health` on `http://127.0.0.1:4380`, and the output
  names the URL and `changebook open`

#### Scenario: The port is taken

- **WHEN** another program listens on port 4380
- **THEN** `serve` exits 1 saying the port is in use, and whether a changebook answers there

### Requirement: The local passphrase is made, kept and never shown

On a first start, `serve` SHALL write a random passphrase (32 bytes, base64url) to `<data>/passphrase` with mode 0600
and use it; later starts SHALL reuse it. It SHALL never appear in any output, log or error.

#### Scenario: A restart

- **WHEN** `serve` is stopped and started again
- **THEN** it uses the same passphrase, and tokens issued before still work

### Requirement: changebook open logs the browser in

`changebook open [<bundle>]` SHALL ask the server for a one-time login code with the CLI's token and open
`<server>/login?code=<code>` (and the bundle's page after it, when named) in the default browser, or print the link when
no browser can be opened.

#### Scenario: Opening the web

- **WHEN** the owner runs `changebook open` with `serve` running
- **THEN** the browser shows the list of changes, logged in, without the passphrase being typed or shown

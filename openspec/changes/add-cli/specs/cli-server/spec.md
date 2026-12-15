## ADDED Requirements

### Requirement: Credentials come from the environment or from login

With `CHANGEBOOK_URL` and `CHANGEBOOK_PASSPHRASE` set and no stored token for that server, the first command that needs
the server SHALL exchange the passphrase for a token named `<user>@<host>` and store the server, the token and the
name in `$XDG_CONFIG_HOME/changebook/credentials.json` with mode 0600; a refused stored token SHALL be replaced the same
way once. `changebook login [--server <url>] [--name <name>]` SHALL do the same with the passphrase read with hidden
input on stderr. `CHANGEBOOK_TOKEN` SHALL take precedence over both. `logout` SHALL revoke the token in use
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

### Requirement: publish sends the next version

`changebook publish [--note <text>] [--draft]` SHALL set `version` to the server's latest version + 1 (1 for a new
id), require a version note from version 2 on, refuse a format the server does not read, check and pack the bundle,
upload it, and on success print the URL and the warnings, record the published version, and clear `addresses` and
`versionNote` for the next round. On a version conflict it SHALL say who is ahead and exit 1.

#### Scenario: The first publish

- **WHEN** an agent publishes a new valid bundle
- **THEN** version 1 is created and the CLI prints its web URL

#### Scenario: A second version without a note

- **WHEN** the server has version 1 and `publish` runs without a note
- **THEN** the CLI exits 2 asking for `--note` and uploads nothing

#### Scenario: Answers go along

- **WHEN** `address c1 "Done: …"` ran before `publish` of version 2
- **THEN** version 2 carries the answer, thread `c1` is resolved in version 2, and `bundle.json` has no addresses left

### Requirement: comments shows feedback where it sits

`changebook comments [--state <state>] [--version <n>] [--json]` SHALL print the threads placed into the latest (or
given) version, each with a place an agent can open (file and lines, or walkthrough step and block, or spec and
requirement), the placement (`moved from …`, `changed since vN`, `outdated`), the quote, the body and the replies.

#### Scenario: A comment on a diff line

- **WHEN** the owner commented on new lines 12–13 of `src/guard.ts` in version 1 and the agent lists comments
- **THEN** the thread is printed with `src/guard.ts:12-13`, the comment's text and its author

### Requirement: comments shows the reviews that matter

`changebook comments` without `--wait` SHALL print, before the threads, the reviews that matter now, each with its
round, version, verdict and body: every review sent since the latest version was published, and every earlier review
with a thread among the listed ones (with `--state all`, every review). What `--wait` has already seen SHALL NOT hide
them. `--json` SHALL give `{ reviews, threads }`.

#### Scenario: An approve with an overall comment and no thread

- **WHEN** the owner approved version 1 with an overall comment and no thread, and the agent lists comments (after a
  `--wait` that printed the review, or without one)
- **THEN** the CLI prints the review's verdict and its overall comment, then that there are no open threads

### Requirement: Waiting for feedback

`changebook comments --wait [<seconds>]` SHALL print the reviews sent since the last one this bundle folder saw, and
if there are none, wait for the next review up to the given time (default 600 seconds), then print it with its
threads; at the end of the time it SHALL say there is no feedback yet and exit 0. While the server cannot be reached
or its proxy answers 502, 503 or 504, it SHALL try again with growing pauses until the time is up, and only then fail.

#### Scenario: Feedback arrives

- **WHEN** the agent waits and the owner sends a review with two comments five minutes later
- **THEN** the CLI prints the review's verdict, its text and both threads, and records the review as seen

#### Scenario: The server restarts during the wait

- **WHEN** the agent waits a day and the server is unavailable for a minute in between, after which the owner sends
  a review
- **THEN** the CLI says on stderr that it tries again, keeps waiting, and prints the review when it arrives

### Requirement: Answering threads

`changebook address <thread> <reply>` SHALL add the answer to `bundle.json` `addresses` for the next publish;
`reply`, `resolve` and `reopen` SHALL act on the server at once, with an optional reply.

#### Scenario: A question without a code change

- **WHEN** the agent runs `changebook resolve c2 --reply "It is covered by the existing guard."`
- **THEN** thread `c2` has that reply and is resolved without a new version

### Requirement: Other server commands

`changebook status <status>` SHALL set the change's status, `open` SHALL print the change's URL, `pull [<id>]
[--version <n>]` SHALL unpack a published version into `.changebook/<id>/` without overwriting unpublished work unless
`--force`.

#### Scenario: Merged

- **WHEN** the agent runs `changebook status merged` after merging the branch
- **THEN** the change is shown as merged

### Requirement: The CLI matches its plugin and the server

The CLI SHALL be the file shipped in the plugin, with the plugin's version. Before its first call to a server in a run it
SHALL read the server's API version and bundle formats and refuse to go on, exit 1, when it does not speak that API
version or the server does not read its format, naming `changebook self-update`. `changebook self-update` SHALL update
the plugin through Claude Code's plugin commands, and print those commands when Claude Code is not on the `PATH`.

#### Scenario: A server ahead of the plugin

- **WHEN** the server answers API version 2 and the CLI speaks version 1
- **THEN** every server command exits 1 with "update the plugin: changebook self-update" and sends nothing else

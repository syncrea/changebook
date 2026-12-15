## ADDED Requirements

### Requirement: Comments are anchored by the server

`POST /api/bundles/:id/comments` SHALL take a version, a target reference (or `bundle`), an optional quote and a
Markdown body up to 20 000 characters; SHALL check the target against that version's index (422
`unresolved-reference` otherwise) and the quote against the target's text; and SHALL store the anchor with the
snapshot it takes itself. The author SHALL be the person "Owner" for a session and the agent named by the token for a
token.

#### Scenario: A comment on a diagram node

- **WHEN** the owner comments on `walk:then-the-command-line-passes-it-on/1/main` in version 1
- **THEN** the thread's anchor holds that target and the node's label as its snapshot, and the author is "Owner" as a
  person

#### Scenario: A quote that is not in the target

- **WHEN** the quote's exact text does not occur in the target's text
- **THEN** the answer is 422 `quote-not-found`

### Requirement: A person's comments go out as a review

A person's comment SHALL be a draft unless sent with `draft: false`: visible, editable and deletable only by its
session. `POST /api/bundles/:id/reviews` with a version, a verdict (`request-changes`, `approve`, `comment`) and an
optional text SHALL publish all of the session's drafts on that bundle as one numbered review and apply the verdict
to the status. An agent's comment SHALL be published at once.

#### Scenario: Three comments and a verdict

- **WHEN** the owner writes three draft comments and sends a review `request-changes`
- **THEN** review 1 holds the three threads, they become visible to agents, and the status is `changes-requested`

#### Scenario: Drafts stay private

- **WHEN** an agent lists the comments while the owner has drafts
- **THEN** the drafts are not in the answer

### Requirement: Replies, resolutions, reopening

Any caller SHALL be able to reply to a published thread, to resolve it (optionally with a reply) and to reopen it
(optionally with a reply); each SHALL be recorded with its author and time. A published version SHALL reply to and
resolve every thread in its `addresses`, recording the version as `resolvedIn`.

#### Scenario: An agent answers in a new version

- **WHEN** version 2 is published with `addresses: [{ comment: c1, reply: "Done …" }]`
- **THEN** thread `c1` has the reply by the publishing agent, is resolved, and `resolvedIn` is 2

#### Scenario: The owner is not satisfied

- **WHEN** the owner reopens `c1` with a reply
- **THEN** the thread is open again with both replies in order

### Requirement: Threads are placed into the version looked at

Listing threads for a version SHALL answer, for each thread made on that or an earlier version, its placement in that
version (`same`, `moved` with the new target, `changed`, `outdated`), computed by the format's placement along every
version in between. Threads made on a later version SHALL NOT be listed for an earlier one.

#### Scenario: A comment on lines that moved

- **WHEN** a thread made on lines 12–13 in version 1 is listed for version 3, and versions 2 and 3 each inserted lines
  above
- **THEN** its placement is `moved` with the target of those lines in version 3

### Requirement: Agents can wait for feedback

`GET /api/bundles/:id/reviews?after=<round>&wait=<seconds>` SHALL answer at once with the reviews after that round
when there are any, and otherwise hold the request until a review is sent (answering it) or the wait (at most 120
seconds) ends (answering 204).

#### Scenario: Waiting

- **WHEN** an agent waits after round 1 and the owner sends review 2 twenty seconds later
- **THEN** the agent's request answers with review 2 right after it is sent

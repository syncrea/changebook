## ADDED Requirements

### Requirement: Publishing a version

`POST /api/bundles/:id/versions` SHALL take a bundle's `.tar.gz` as the body (`Content-Type: application/gzip`),
read it with the format's limits, check it, and store it as a new version only if it has no error, its id equals
`:id`, its `version` is the last version + 1 (1 for a new id), the change is not merged or closed, and every comment
it addresses is open on this bundle. It SHALL answer 201 with the id, the version, the web URL and the warnings.
Nothing SHALL be stored when any condition fails.

#### Scenario: The first version

- **WHEN** an agent publishes the example bundle with `version: 1` and the id is new
- **THEN** the answer is 201 with version 1, and the bundle is listed with status `in-review`

#### Scenario: Two agents publish version 3

- **WHEN** version 3 is published while another publish of version 3 has just succeeded
- **THEN** the second answer is 409 `version-conflict` with `latest: 3` and nothing of it is stored

#### Scenario: A bundle with an error

- **WHEN** the bundle has an unresolved reference
- **THEN** the answer is 400 `invalid-bundle` with the findings, and nothing is stored

#### Scenario: Too large

- **WHEN** the body exceeds the compressed limit
- **THEN** the answer is 413 `too-large` before the whole body is read

#### Scenario: A crash after the version was written

- **WHEN** the server stops after the version's folder was renamed into place and before its log line was written
- **THEN** after a restart the version is listed and its addressed comments are resolved

### Requirement: Versions never change

A published version's files, archive and metadata SHALL never be changed through the API, nor removed except when
the whole change is deleted, and SHALL be served with caching as immutable.

#### Scenario: Reading an old version

- **WHEN** version 1 is read after version 3 was published
- **THEN** its files are byte for byte those published as version 1

### Requirement: Reading bundles and versions

The server SHALL list bundles with title, repo, status, latest version, author, times and the number of open threads,
filterable by status (open ones by default), repo and text; SHALL answer a bundle's details with its versions and
reviews; SHALL answer a version's `bundle.json`, its index and its metadata; SHALL serve a version's raw files only by
paths that exist in it, as `text/plain` or their checked image type with `nosniff` and a sandboxing CSP; and SHALL
serve the version's archive for download.

#### Scenario: A path that is not in the bundle

- **WHEN** a file is asked for as `files/../../auth.json`
- **THEN** the answer is 404 `not-found`

#### Scenario: Open changes first

- **WHEN** the list is asked for without a status
- **THEN** it holds the drafts, in-review, changes-requested and approved changes, newest update first

### Requirement: The status of a change

A change's status SHALL be one of `draft`, `in-review`, `changes-requested`, `approved`, `merged`, `closed`. Publishing
SHALL set it to the bundle's requested status; a review SHALL set `changes-requested` or `approved` by its verdict;
`PATCH /api/bundles/:id` SHALL set `draft`, `in-review`, `merged` or `closed`. Approval SHALL name the version it was
given on.

#### Scenario: A new version after approval

- **WHEN** version 2 was approved and version 3 is published as `in-review`
- **THEN** the status is `in-review` and the details still say version 2 was approved

#### Scenario: Merged by the agent

- **WHEN** an agent sets the status `merged`
- **THEN** the change is merged and a further publish answers 409 `bundle-closed`

### Requirement: Comparing versions

`GET /api/bundles/:id/compare?from=<a>&to=<b>` SHALL answer the format's comparison of the two versions, and 400 when
`from` is not older than `to`.

#### Scenario: What the feedback changed

- **WHEN** versions 2 and 3 are compared
- **THEN** the answer lists the changed files and steps and version 3's note and addressed threads

### Requirement: Changes are announced

`GET /api/events` SHALL stream server-sent events for new and deleted bundles, new versions, status changes, changed threads and
submitted reviews, each with ids only, and a keep-alive at least every 30 seconds.

#### Scenario: The owner looks at version 2 while version 3 arrives

- **WHEN** an agent publishes version 3
- **THEN** every open event stream receives `version-published` with the id and version 3

### Requirement: The server hands out the web

The server SHALL serve the web's built files at `/` with an `index.html` fallback for other paths outside `/api`, with
a strict Content-Security-Policy. `GET /api/meta` SHALL name the server's version, its API version, the bundle formats
it reads and its limits.

#### Scenario: A deep link

- **WHEN** a browser opens `/c/hello-name/v/2`
- **THEN** it receives `index.html` with the CSP header

### Requirement: Deleting a change

`DELETE /api/bundles/:id?confirm=<id>` SHALL delete the whole change (versions, threads, reviews) only when `confirm`
repeats the id, SHALL keep its folder aside on the server for 30 days before removing it, SHALL free the id for a new
change, and SHALL announce `bundle-deleted`.

#### Scenario: Deleting with the right confirmation

- **WHEN** the owner deletes `hello-name` with `confirm=hello-name`
- **THEN** the answer is 204, the change is no longer listed, its versions answer 404, and publishing `hello-name`
  version 1 is accepted again

#### Scenario: A wrong confirmation

- **WHEN** a delete of `hello-name` carries `confirm=hello`
- **THEN** the answer is 400 `confirm-mismatch` and nothing changes

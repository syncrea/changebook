## MODIFIED Requirements

### Requirement: Reading bundles and versions

The server SHALL list bundles with title, repo, status, latest version, author, times and the number of open threads,
filterable by status (open ones by default), repo and text; SHALL answer a bundle's details with its versions and
reviews; SHALL answer a version's `bundle.json`, its stored index (with file summaries, not file texts) and its
metadata; SHALL serve a version's raw files only by paths that exist in it, as `text/plain` or their checked image
type with `nosniff` and a sandboxing CSP; and SHALL serve the version's archive for download.

#### Scenario: A path that is not in the bundle

- **WHEN** a file is asked for as `files/../../auth.json`
- **THEN** the answer is 404 `not-found`

#### Scenario: Open changes first

- **WHEN** the list is asked for without a status
- **THEN** it holds the drafts, in-review, changes-requested and approved changes, newest update first

#### Scenario: A version without its file texts

- **WHEN** a version that touches 151 files is asked for
- **THEN** the answer holds a summary of each file and none of their diff lines or contents

## ADDED Requirements

### Requirement: One file's diff

`GET /api/bundles/:id/versions/:n/diff/<path>` SHALL answer the parsed diff of one touched file of the version, read
from that file's part of `changes.patch`, and 404 `not-found` for a path the version does not touch. The answer SHALL
never change for a version and SHALL be cacheable for good.

#### Scenario: The diff of a file

- **WHEN** the diff of `src/guard.ts` in version 2 is asked for
- **THEN** the answer is that file's hunks and lines, the same as in the whole parsed `changes.patch`

#### Scenario: A file the version does not touch

- **WHEN** the diff of `src/other.ts` is asked for and version 2 does not touch it
- **THEN** the answer is 404 `not-found`

### Requirement: A large change does not exhaust the server

Reading a version, placing threads through its versions and comparing two of its versions SHALL keep the server
within its configured heap for any change inside the limits. Placing an anchor on a file or its lines SHALL read only
that file in each version it passes, and the indexes the server keeps in memory SHALL be bounded in number.

#### Scenario: Threads on a long change

- **WHEN** the owner lists the threads of a change with 40 versions, each touching 2 000 files, and threads made in
  version 1
- **THEN** the answer arrives and the server stays within a 384 MB heap

#### Scenario: Comparing two large versions

- **WHEN** two versions that each touch 2 000 files, of which 10 differ, are compared
- **THEN** only the contents of those 10 files are read, and the answer lists all 2 000 with their status

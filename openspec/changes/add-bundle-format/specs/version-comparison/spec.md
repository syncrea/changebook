## ADDED Requirements

### Requirement: Two versions of a bundle can be compared

Comparing two versions of one bundle SHALL answer: whether `base` changed; per touched path, whether it was added,
removed, unchanged or changed between the versions, with a line diff of the whole after-contents for changed text
files; per walkthrough step (matched by slug), whether it was added, removed, unchanged or changed, with a block
diff; per OpenSpec document and requirement, the same; and the version notes and addressed comments of every version
after the first up to the second.

#### Scenario: One file changed after feedback

- **WHEN** version 3 differs from version 2 only in lines 12–13 of `src/guard.ts` and in step `guard`
- **THEN** the comparison lists `src/guard.ts` as changed with a hunk around those lines, step `guard` as changed,
  every other file and step as unchanged, and version 3's note and addressed comments

#### Scenario: A rebase

- **WHEN** version 3 has another `base` than version 2
- **THEN** the comparison says the base changed and still compares the after-contents

#### Scenario: Comparing across versions

- **WHEN** version 1 is compared with version 3
- **THEN** the notes and addressed comments of versions 2 and 3 are both in the answer

### Requirement: Comparison refuses different bundles

Comparing SHALL refuse two bundles with different ids, or a first version not older than the second.

#### Scenario: Different ids

- **WHEN** a version of `passkey-login` is compared with one of `support-requests`
- **THEN** the answer is the error `different-bundles`

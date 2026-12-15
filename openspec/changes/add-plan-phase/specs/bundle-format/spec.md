## MODIFIED Requirements

### Requirement: bundle.json is strict and versioned

`bundle.json` SHALL match the schema of its format. Format 1 SHALL hold `format`, `id`, `version`, `title`,
`summary`, `repo`, `base`, `head`, `author`, `status`, `createdAt`, `files`, `tool`, and optionally `openspec`,
`versionNote`, `addresses`; format 2 SHALL hold the same and `phase`, which SHALL be `plan` or `build`. Unknown fields
SHALL be an error. `id` SHALL match `^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$`; `base` and `head` SHALL be 40
hexadecimal characters; `status` SHALL be `draft` or `in-review`. From version 2 on, `versionNote` SHALL be present. A
reader SHALL read formats 1 and 2, SHALL read a format 1 bundle as phase `build`, and SHALL refuse a `format` it does
not know. Writers SHALL write format 2.

#### Scenario: An unknown field

- **WHEN** `bundle.json` holds `"titel": "x"` besides its fields
- **THEN** reading answers the error `schema` naming the field `titel`

#### Scenario: A second version without a note

- **WHEN** `version` is 2 and `versionNote` is missing
- **THEN** reading answers the error `schema` naming `versionNote`

#### Scenario: A newer format

- **WHEN** `format` is 3
- **THEN** reading answers the error `unknown-format` and reads nothing else

#### Scenario: A plan

- **WHEN** a format 2 `bundle.json` holds `"phase": "plan"`
- **THEN** reading succeeds and the bundle is a plan

#### Scenario: A format 1 bundle

- **WHEN** a format 1 `bundle.json` without `phase` is read
- **THEN** reading succeeds and the bundle's phase is `build`

### Requirement: A bundle has a fixed layout

A bundle SHALL be a folder holding `bundle.json`, `walkthrough.md`, `changes.patch` and `files/`, and MAY hold
`openspec/` (with `proposal.md`, `design.md`, `tasks.md`, `specs/<capability>/spec.md`) and `assets/`. Under `files/`
it SHALL hold `before/` and `after/` copies of touched files and, from format 2 on, MAY hold `context/<path>`: files
the walkthrough or the OpenSpec documents refer to with `code:` that the patch does not touch, as they are at the
bundle's head. Any other file or folder SHALL be a finding of the checks. Paths SHALL NOT contain `..` segments, a
leading `/`, a backslash or a control character.

#### Scenario: The minimal bundle

- **WHEN** a folder holds a valid `bundle.json`, a `walkthrough.md` with a title and one step, a `changes.patch`
  that modifies one file, and that file under `files/before/` and `files/after/`
- **THEN** reading it succeeds and the checks report no error

#### Scenario: A stray file

- **WHEN** the folder also holds `notes.txt`
- **THEN** the checks report the error `unexpected-file` for `notes.txt`

#### Scenario: A plan pointing at existing code

- **WHEN** a format 2 plan's patch touches only `openspec/changes/add-name/design.md`, its walkthrough links
  `code:src/greet.ts#L1`, and the folder holds `files/context/src/greet.ts`
- **THEN** the checks report no error and the reference resolves to line 1 of that file

#### Scenario: A context file that is also touched

- **WHEN** the folder holds `files/context/src/greet.ts` and the patch modifies `src/greet.ts`
- **THEN** the checks report the error `context-touched`

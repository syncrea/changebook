## ADDED Requirements

### Requirement: One image runs everything

The image SHALL run the API and serve the web from one process as a non-root user, keep all data under
`/data`, read its passphrase from the environment or a file, and report its health at `/api/health`.

#### Scenario: A fresh start

- **WHEN** the image starts with an empty `/data` and a passphrase
- **THEN** it becomes healthy and the web's login page loads

#### Scenario: No passphrase

- **WHEN** the image starts without a passphrase
- **THEN** the container exits with a message naming the missing variable

### Requirement: Data survives updates

Updating the image SHALL keep every bundle, version, comment, session and token in `/data`.

#### Scenario: A new image

- **WHEN** the stack's container is recreated from a newer image
- **THEN** the list, the versions and the threads are as before and existing tokens still work

### Requirement: The smoke check proves the image

A smoke check SHALL build the image, start it, log in, publish two versions of the example bundle, read them back and
compare them, check the page's security headers, publish with the built CLI, and remove what it started.

#### Scenario: Running the smoke check

- **WHEN** `npx nx smoke image` runs on a machine with Docker
- **THEN** it ends with success and leaves no container or data behind

### Requirement: A preview shows something

A preview made from the template SHALL start with its own passphrase and the example bundles published, so the owner
sees a change with two versions right away.

#### Scenario: Previewing a branch

- **WHEN** the image of a branch is pushed as `changebook:preview-comments` and
  `previews up comments --template changebook` runs
- **THEN** `https://preview-comments.${DOMAIN}` shows the login and, after it, the example change with versions
  1 and 2

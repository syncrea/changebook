## ADDED Requirements

### Requirement: The image is public and runs anywhere

The image SHALL be published on `ghcr.io/syncrea/changebook` for `linux/amd64` and `linux/arm64`, and
`docs/self-hosting.md` SHALL show how to run it bound to `127.0.0.1` with a data folder, the variables it reads, how to
back it up and update it, and why it is not meant to be exposed to the internet.

#### Scenario: Running it from the docs

- **WHEN** someone follows `docs/self-hosting.md` on a machine with Docker
- **THEN** the server answers on `http://127.0.0.1:<port>` only, and its data is in the folder they chose

## REMOVED Requirements

### Requirement: A preview shows something

**Reason**: Previews run on the owner's LAN server; the template, its seed and its documentation belong to the
owner's server repository, not to the public project.

**Migration**: The preview template and `docs/deploying.md` move to the owner's server repository; the image keeps
the example bundles and the seed script, which any preview setup can use.

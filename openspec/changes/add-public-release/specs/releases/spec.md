## ADDED Requirements

### Requirement: One version for the whole product

A release SHALL give the image, the CLI, the plugin manifests and the npm package one version, decided by the version
plans since the last release, written into every manifest, recorded in `CHANGELOG.md`, committed and tagged
`v<version>`. A check SHALL fail when the manifests disagree, and on a pull request that changes something people notice
without a version plan.

#### Scenario: Cutting a release

- **WHEN** the owner runs `npm run release` on a green `main` with two version plans (a minor and a patch)
- **THEN** the minor version is bumped everywhere, `CHANGELOG.md` has a section with both entries, and the commit is
  tagged `v<version>`

### Requirement: A tag publishes the image and the release

Pushing a `v<version>` tag SHALL run the checks, build the image for `linux/amd64` and `linux/arm64`, push it to
`ghcr.io/syncrea/changebook` as `<version>`, `<major>.<minor>` and (for a version without a pre-release part) `latest`,
with OCI labels, provenance and an SBOM, and create the GitHub release with the version's changelog section and the CLI
files attached.

#### Scenario: A release on an ARM machine

- **WHEN** someone runs `docker pull ghcr.io/syncrea/changebook:<version>` on an arm64 Mac or Linux machine
- **THEN** they get the arm64 image, and its labels name the repository, the licence and the version

#### Scenario: A pre-release

- **WHEN** the tag is `v0.4.0-rc.1`
- **THEN** the image is pushed without `latest` and the GitHub release is marked pre-release

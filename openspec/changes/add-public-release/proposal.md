# Proposal: changebook as an open-source project

## Why

changebook started as a tool for one owner's LAN, in the orbit of origami. It is useful to anyone who reviews the work
of coding agents, and the owner wants to publish it as open source: a public repository on GitHub, a licence, a build
anyone can check, releases with notes, and an image anyone can pull. Today the repository has none of that (no licence,
`"license": "UNLICENSED"`, no community files, no CI, an image only in the owner's private registry) and its documents
name the owner's private infrastructure.

The first public version is for **one person on their own machine**: their agents and their browser on the same
computer, the server on localhost. Several people, accounts and collaboration come later. How changebook runs locally
and reaches agents other than Claude Code is `add-agent-portability`; this change makes the repository fit to be public
and gives it its pipeline.

## What Changes

- **Licence** (D1): Apache-2.0, copyright syncrea GmbH, with a `NOTICE`; every `package.json` says `Apache-2.0`.
- **Third-party notices** (D2): what each artifact ships (the CLI bundle, the web, the image) comes with the licences of
  the code inside it, generated and checked against a fresh build; the Geist fonts (OFL-1.1) and elkjs (EPL-2.0) are
  named.
- **Community files** (D3): a README for people who have never heard of changebook, `CONTRIBUTING.md`, `SECURITY.md`
  with the localhost-only model, a code of conduct, issue and pull request templates, Dependabot, and `AGENTS.md` as the
  one instructions file for every agent (`CLAUDE.md` imports it).
- **No private details** (D4): the owner's LAN deployment (`docs/deploying.md`, hosts, registry, paths in his home)
  moves to the owner's server repository; a generic `docs/self-hosting.md` replaces it; the OpenSpec changes and
  `openspec/config.yaml` stop naming private hosts and paths.
- **CI** (D5): every pull request and push to `main` runs lint, typecheck, tests, build, the end-to-end check, the
  OpenSpec validation, the check that the committed CLI is a fresh build, and the image's smoke check.
- **Releases** (D6, D7): Nx release with version plans, one version for the whole product, tag `v<version>`, a
  changelog; a tag push builds the image for amd64 and arm64, pushes it to `ghcr.io/syncrea/changebook`, and creates the
  GitHub release with its notes.
- **Going public** (D8): a checklist the owner runs once (secret scan, repository settings, the package made public),
  ending with a **fresh git history**: the public repository starts with one commit of the cleaned tree.

## Capabilities

### New Capabilities

- `open-source`: the licence, the notices, the community files, no private details.
- `ci`: the checks on every pull request and push.
- `releases`: versions, changelog, tags, the image on GHCR, the GitHub release.

### Modified Capabilities

- `deployment` (`add-deployment`): the image is built for two architectures and published on GHCR; the LAN stack and
  its previews leave this repository.

## Impact

- New: `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES` per artifact, `CONTRIBUTING.md`, `SECURITY.md`,
  `CODE_OF_CONDUCT.md`, `AGENTS.md`, `.github/` (workflows, templates, Dependabot), `docs/self-hosting.md`,
  `docs/releasing.md`, `.nx/version-plans/`, a notices script.
- Changed: every `package.json` (licence), `CLAUDE.md`, `README.md`, `nx.json` (release), `apps/image/Dockerfile`
  (comments, labels), `openspec/config.yaml`, the OpenSpec changes that name private hosts.
- Moved: `docs/deploying.md` into the owner's server repository; the owner's server pulls the image from GHCR
  afterwards.
- The owner's accounts: GHCR package visibility, branch protection, private vulnerability reporting. The npm package
  and its trusted publishing are `add-agent-portability`'s.
- No new runtime dependency.

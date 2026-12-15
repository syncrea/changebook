# Tasks

Groups 1–5 in this repository, in any order after 1. Group 6 is the owner's, step by step, when everything else is merged
(it changes the repository on GitHub and its history).

## 1. Licence and notices

- [x] 1.1 `LICENSE` (Apache-2.0 text), `NOTICE` (D1); `"license": "Apache-2.0"` in every `package.json`.
- [x] 1.2 `scripts/third-party-notices.mjs` with the licence allowlist (D2); `plugin/THIRD_PARTY_NOTICES.md` from the
      CLI's metafile, written by `nx build cli`; a spec comparing it with a fresh run.
- [x] 1.3 The web's production build keeps `extractLicenses`; the image copies `LICENSE`, `NOTICE` and the web's
      notices into `/app`; the smoke check asserts they are there.

## 2. Community files

- [x] 2.1 `AGENTS.md` from `CLAUDE.md` without private paths; `CLAUDE.md` becomes `@AGENTS.md` (D3).
- [x] 2.2 `README.md` rewritten for strangers (D3): what, for whom, quick start (links to the install of
      `add-agent-portability` once it exists), screenshot.
- [x] 2.3 `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md` (D3).
- [x] 2.4 `.github/ISSUE_TEMPLATE/` (bug, feature, config), `.github/pull_request_template.md`,
      `.github/dependabot.yml` (D3).

## 3. Private details

- [ ] 3.1 `docs/deploying.md` moved to the owner's server repository (in that repository, with the owner) and
      switched to the GHCR image; `docs/self-hosting.md` here (D4).
- [x] 3.2 `openspec/config.yaml`, `apps/image/Dockerfile` comments, the designs, proposals and tasks of the open
      changes rewritten where they name private hosts, addresses or paths (D4).
- [x] 3.3 `scripts/check-private.mjs`: the grep of D4 with its allowlist, as `npm run check:private`.

## 4. CI

- [x] 4.1 `.github/workflows/ci.yml` with the jobs checks, e2e, image (D5); actions pinned by hash.
- [ ] 4.2 A run on a pull request of this branch is green, including the drift check of the committed CLI.

## 5. Releases

- [x] 5.1 `nx.json` `release` (D6): one group, version plans, `v{version}` tags, root `CHANGELOG.md`, origami's
      changelog renderer copied to `tools/`; `release`, `release:dry`, `release:check` scripts.
- [x] 5.2 The version-sync step and a spec that the manifests agree (D6).
- [x] 5.3 `.github/workflows/release.yml` (D7): checks, multi-arch image to GHCR with labels, provenance and SBOM,
      the GitHub release with the changelog section and the CLI files.
- [ ] 5.4 `docs/releasing.md` (D6); a dry run of the workflow against a pre-release tag on a fork or a test tag.

## 6. Going public (the owner, in order; D8)

- [ ] 6.1 Groups 1–5 merged, CI green on `main`.
- [ ] 6.2 gitleaks over the full history and the tree; `npm run check:private` clean.
- [ ] 6.3 The old history archived privately (a private repository or a `git bundle`), then `main` replaced by one
      commit of the cleaned tree; old branches and worktrees discarded.
- [ ] 6.4 The repository made public; branch protection, private vulnerability reporting, Dependabot alerts.
- [ ] 6.5 The first release tagged; the GHCR package made public and linked.
- [ ] 6.6 The owner's server pulls from GHCR; the owner's marketplace points at the public repository.

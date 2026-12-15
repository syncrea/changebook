# Releasing

changebook has one version for the whole product: the image, the CLI (`plugin/bin/changebook`), the plugin's manifests
and, later, the npm package all carry it. It stays below 1.0 until the bundle format and the API are declared stable.
Releases are made with Nx release and version plans; a tag `v<version>` publishes them.

## While working: version plans

Every pull request that changes something people notice (the CLI, the API, the web, the image, the plugin's skill)
carries a version plan: `npm run release:plan` (or a file `.nx/version-plans/<descriptive-name>.md` by hand):

```markdown
---
changebook: minor
---

Comments can be answered from the CLI (`changebook reply`).
```

`minor` for something new, `patch` for an improvement or a fix (also before 1.0: a minor bumps the minor version).
The text is the changelog entry: one or two sentences written for people who use changebook, not for its developers.
`npm run release:check` says whether a plan is needed; CI runs it on every pull request. Changes nobody notices (specs,
docs, OpenSpec, CI, scripts) need none.

## Cutting a release

1. **Green `main`.** CI is green on `main`, the working tree is clean and up to date (`git pull`), and Node is the
   one of `.nvmrc` (an older npm rewrites the lock file).
2. **Look first.** `npm run release:dry` shows the version the plans give, the manifests the version-sync step writes
   and the changelog entry. Nothing changes.
3. **Release.** `npm run release`: Nx versions `packages/cli/package.json` and the lock file; `scripts/version-sync.mjs`
   writes the version into `plugin/.claude-plugin/plugin.json` (and `plugin/plugin.json` and
   `.claude-plugin/marketplace.json` once they exist); `nx build cli` rebuilds the CLI with it; Nx adds the entry to
   `CHANGELOG.md`, removes the plans, commits `chore: release <version>` and tags `v<version>`. A pre-release is
   given as the version: `npm run release -- 0.5.0-rc.1`.
4. **Push.** `git push --follow-tags` (the tag is annotated, so it goes along).

The tag's workflow (`.github/workflows/release.yml`) does the rest: the checks of CI against the tag, the image for
`linux/amd64` and `linux/arm64` on `ghcr.io/<owner>/changebook` as `<version>`, `<major>.<minor>` and `latest`, with
labels, provenance and an SBOM, and the GitHub release with the version's changelog section and the CLI's files. A
pre-release (`v0.5.0-rc.1`) gets only its own image tag and is marked as such on GitHub.

## When something fails

- **The workflow fails**: fix the cause on `main` and release it as the next patch. A tag is never moved; one that
  published nothing may be deleted (`git push --delete origin v<version>`).
- **The manifests disagree** (`node scripts/version-sync.mjs --check` fails, or the spec in `packages/cli`): run
  `node scripts/version-sync.mjs <version>` with the version of `packages/cli/package.json`, then `npx nx build cli`.

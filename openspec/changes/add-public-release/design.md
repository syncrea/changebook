# Design: changebook as an open-source project

## Context

- **Licences today**: the root and every workspace `package.json` say `UNLICENSED`; there is no `LICENSE`. The runtime
  dependencies (from `package-lock.json`, non-dev) are almost all MIT, ISC, BSD or Apache-2.0; the exceptions are the
  Geist fonts (`@fontsource-variable/geist{,-mono}`, OFL-1.1), `elkjs` (EPL-2.0, through Mermaid), DOMPurify
  (MPL-2.0 or Apache-2.0) and one Unlicense package. None of them stops an Apache-2.0 release; EPL-2.0 and OFL-1.1 ask
  that their licence travels with the unchanged code.
- **Notices today**: `packages/cli/scripts/bundle.mjs` bundles with `legalComments: 'none'`, so `plugin/bin/changebook`
  and `changebook-mermaid.mjs` carry no licence at all; the web's production build writes
  `apps/web/dist/3rdpartylicenses.txt`; the image copies the API's `node_modules` (each with its own licence file) and
  the web's files.
- **Private details**: `docs/deploying.md` (the LAN server's address, the owner's LAN domain, the private registry,
  ssh and paths on the server), `CLAUDE.md` and `openspec/config.yaml` ("internal LAN tool", paths under the owner's
  home, the owner's server repository), the comments of `apps/image/Dockerfile`, and the designs of
  `add-deployment`, `add-agent-skill`, `add-cli` and `add-bundle-format`. The specs' 192.168.x addresses are
  made-up test inputs and stay. The history holds test passphrases only, but every private host above.
- **origami** has the release flow to copy (`nx.json` `release`: version plans, conventional commit titles, a custom
  changelog renderer; `docs/releasing.md`), but not its licence: origami's are proprietary preview terms.

## Goals / Non-Goals

**Goals:** a repository a stranger can read, build, test, use and contribute to; every artifact with honest licence
notices; a release made by one command and one tag push; nothing private in the tree or its history.

**Non-Goals:** running changebook without Docker and reaching other agents (`add-agent-portability`); accounts or
several users; a website or documentation site; signing the image (later, with cosign, if anyone asks).

## Decisions

### D1 — Apache-2.0

The repository is licensed under Apache-2.0, copyright syncrea GmbH. Over MIT it brings an explicit patent licence
from every contributor (ending for anyone who sues over patents in the project), says that contributions come in
under the same licence (section 5), so neither a CLA nor a DCO is needed, and has the `NOTICE` convention the
third-party notices (D2) fit into. `LICENSE` holds the full text, `NOTICE` the project's name, the copyright and a
pointer to the third-party notices. No licence header in every source file: the `LICENSE` at the root covers the
tree. Every `package.json` (root and workspaces) says `"license": "Apache-2.0"`.

### D2 — Notices travel with each artifact, generated and checked

One script, `scripts/third-party-notices.mjs`, writes the licences of what an artifact ships, taken from the
installed packages' own licence files (name, version, licence, text; one text per distinct licence and copyright):

- **The CLI** (`plugin/bin/`): from esbuild's metafile of `bundle.mjs` (the packages whose files ended up in either
  bundle), written as `plugin/THIRD_PARTY_NOTICES.md` next to `bin/`, committed like the bundle. The bundle stays
  without comments (byte-stable, small).
- **The web**: the production configuration keeps `extractLicenses` (`3rdpartylicenses.txt`, Angular's own). It
  covers the scripts only, so the fonts' OFL texts are copied next to the web's files as assets (`licenses/geist`,
  `licenses/geist-mono`).
- **The image**: the web's file as above; the API's `node_modules` keep their own licence files; the image's `/app`
  gets `LICENSE` and `NOTICE`.

A spec compares the committed CLI notices with a fresh run, like `src/build.spec.ts` does for the bundle, so a new
dependency cannot ship without its notice. An allowlist of licences (MIT, ISC, BSD-2/3-Clause, Apache-2.0, 0BSD,
BlueOak-1.0.0, Unlicense, CC0-1.0, OFL-1.1, EPL-2.0, MPL-2.0 OR Apache-2.0, Python-2.0, CC-BY-4.0 for data) fails the
check on any other licence in a shipped package, so it is a decision, not an accident.

### D3 — Community files

- **README**: what changebook is, in one paragraph and one screenshot; who it is for (one person reviewing their own
  agents' changes); a quick start (run the server, install for your agent, publish the example); links to the docs.
  The status line "planned" goes.
- **`CONTRIBUTING.md`**: how to build and test (the commands of today's `CLAUDE.md`), the OpenSpec flow (a change
  starts as a proposal), Conventional Commits with the package as scope, one concern per commit, green checks; that
  contributions are under Apache-2.0 (D1); that agent-written changes are welcome under the same rules, and that a
  changebook of the change is a good pull request description.
- **`SECURITY.md`**: the supported model of version 1 (one person, the server on localhost or a private network, one
  passphrase; not built to face the internet, no multi-user isolation), what counts as a vulnerability (anything that
  breaks that model: rendered content escaping the sanitizer, token or passphrase leaks, path traversal in bundles),
  and reporting through GitHub's private vulnerability reporting.
- **`CODE_OF_CONDUCT.md`**: the Contributor Covenant 2.1, contact through the owner's GitHub.
- **`.github/`**: issue forms (bug, feature) that ask for the version, the agent tool and the platform; a pull request
  template (what, why, the OpenSpec change, checks run); Dependabot for npm, GitHub Actions and the Docker base image,
  weekly, grouped, respecting `save-exact`.
- **`AGENTS.md`** becomes the one instructions file (today's `CLAUDE.md` without private paths): Codex, Copilot,
  Cursor, OpenCode, Pi and others read it. `CLAUDE.md` holds only `@AGENTS.md` (Claude Code's import).

### D4 — No private details, in the tree

- `docs/deploying.md` moves to the owner's server repository (next to `stacks/changebook`), with the switch from the
  private registry to `ghcr.io/syncrea/changebook` (Watchtower follows the GHCR tag).
- `docs/self-hosting.md` replaces it here: the image on GHCR, `docker run` and a Compose example bound to
  `127.0.0.1`, the environment variables, the data folder and its backup, updating, and why it is not meant to be
  exposed (SECURITY.md).
- `openspec/config.yaml`'s context says "for one person, on their machine or private network"; `AGENTS.md` names the
  marketplace and the stack only as "the owner's", without paths.
- The open OpenSpec changes are edited where they name private hosts, addresses or paths: they become "the owner's LAN
  server", "the owner's registry", "the owner's marketplace". The decisions stay as they were.
- A grep in CI (D5) fails on the owner's domain, `192.168.1.152`, the owner's home path and `syncrea-server` outside an allowlist, so they
  do not come back.

### D5 — CI on every pull request and push to `main`

`.github/workflows/ci.yml`, Node from `.nvmrc`, npm cache, `NX_DAEMON=false`, read-only token:

1. **checks**: `npm ci --ignore-scripts`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then
   `git diff --exit-code` (the committed CLI and its notices are a fresh build), `npx -y @fission-ai/openspec@<pinned>
validate --all`, the private-details grep (D4), Prettier `--check`.
2. **e2e**: Playwright's Chromium from its cache, `npm run e2e`, the report uploaded on failure.
3. **image**: `npx nx docker-build image` (amd64) and `npx nx smoke image`.

Nx's cache is not shared (no Nx Cloud). Third-party actions are pinned by commit hash; Dependabot keeps them current.
`concurrency` cancels a superseded run of the same branch.

### D6 — One version, version plans, a changelog

Like origami: `nx release` with version plans (`nx release plan`, files in `.nx/version-plans/`), one fixed release
group for the whole product, so the image, the CLI, the plugin manifests and the npm package carry the same version;
releases start at the plugin's version today (`0.2.0`) and stay below 1.0 until the bundle format and the API are
declared stable. The tag is `v{version}`. `nx release` writes `CHANGELOG.md` at the root with origami's titles ("New",
"Improvements & fixes") and its renderer, without authors or commit links. A `version-sync` step writes the version
into `plugin/.claude-plugin/plugin.json` and `packages/cli/package.json` (and, after `add-agent-portability`, the other
manifests), so they never drift; a spec checks that they agree. `npm run release:check` (origami's) asks for a version
plan for every change people notice; CI runs it on pull requests.

`docs/releasing.md` (short): checks green on `main`, `npm run release:dry`, `npm run release` (version, changelog,
commit, tag), `git push --follow-tags`; the workflow (D7) does the rest.

### D7 — A tag publishes the image and the release

`.github/workflows/release.yml` on `push: tags: ['v*']`, permissions `contents: write`, `packages: write`:

1. The checks of D5 (job reused), against the tag.
2. **Image**: Docker Buildx with QEMU, `linux/amd64` and `linux/arm64` (the base image is pinned by its multi-arch
   index digest already), OCI labels (source, licence, version, revision), pushed to `ghcr.io/syncrea/changebook` as
   `<version>`, `<major>.<minor>`, and `latest` (`latest` only for a version without a pre-release part), with
   provenance and an SBOM attestation from Buildx.
3. **GitHub release**: titled `v<version>`, its body the version's section of `CHANGELOG.md`, the CLI's two files and
   its notices attached, marked pre-release for a pre-release version.

The npm publish joins this workflow in `add-agent-portability`. GHCR needs no setup beyond the first push: the package
appears under the organization, is linked to the repository by the `org.opencontainers.image.source` label, and is
made public once by the owner (D8).

### D8 — Going public, once, in order

A checklist in `tasks.md` the owner runs (or approves step by step), because each step changes something outside the
tree:

1. Every task above merged and green.
2. A secret scan of the whole history (gitleaks) and of the tree; the private-details grep clean.
3. **A fresh history**: a new orphan branch with the cleaned tree as one commit ("Initial public release"), replacing
   `main` on GitHub; the old history stays in a private archive repository (or a local bundle) for the owner. Worktrees
   and branches made before are discarded or rebased by hand.
4. The repository made public; branch protection on `main` (pull request, CI green); private vulnerability reporting
   and Dependabot alerts on.
5. The first release (`v0.x`): the image appears on GHCR and is made public, linked to the repository.
6. The owner's server and marketplace switch to the public sources (GHCR image, public repository).

## Risks / Trade-offs

- **A fresh history loses the story of how changebook was built** (its plan-to-build bundles referred to commits that
  no longer exist publicly) → the private archive keeps it; the OpenSpec changes keep the decisions.
- **Multi-arch builds under QEMU are slow** (the web build on arm64) → acceptable for a release; CI builds amd64 only.
- **The licence allowlist blocks a Dependabot update** that changes a licence → intended; the owner decides.
- **The repository's Claude-specific files** (`.claude/` skills and commands of OpenSpec) stay: they are tooling for
  contributors who use Claude Code and harmless to others.

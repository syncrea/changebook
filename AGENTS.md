# changebook

A review tool for one person, on their machine or private network: coding agents publish **bundles** that describe a
change of a product (a progressive walkthrough with Mermaid diagrams, the patch, the touched files, the OpenSpec
change); a server keeps every version; a web app shows a change as a whole and takes the owner's comments; the agents
read the comments, answer them and publish the next version. One passphrase for everyone (web and agents).

This file holds the instructions for every coding agent working on the repository (`CLAUDE.md` imports it). People
start with `README.md` and `CONTRIBUTING.md`.

**Read the fitting OpenSpec change before structural work.** Until they are archived, the plan lives in
`openspec/changes/`; afterwards the requirements live in `openspec/specs/`. `add-bundle-format` is the contract
every other package builds on (bundle layout, reference grammar, comment anchors, API payloads).

| Where             | What                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `docs/design/`    | The approved look: `DESIGN.md` (binding for `apps/web`), `PRODUCT.md`, the example page `look-and-feel/index.html`, `.impeccable/` context |
| `docs/backlog.md` | Ideas and work we want to do, not yet planned: add new ones there; a planned entry leaves it                                               |

## Packages

| Where             | Name                  | Role                                                                                                                                                    |
| ----------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/format` | `@changebook/format`  | Browser-safe: schemas, references, diff/walkthrough/OpenSpec parsing, checks, anchors, the API contract; `./archive` (Node only): tar.gz read and write |
| `packages/cli`    | `@syncrea/changebook` | The `changebook` command, bundled into `plugin/bin/changebook`; Mermaid's parser for `check` in `plugin/bin/changebook-mermaid.mjs`, loaded on demand   |
| `apps/api`        | `@changebook/api`     | NestJS on Fastify: auth, bundles and versions on disk, comments, reviews, events; serves the web                                                        |
| `apps/web`        | `@changebook/web`     | Angular (no SSR): list, change view, references, versions, comment mode                                                                                 |
| `apps/image`      |                       | The one container image and its smoke check                                                                                                             |
| `apps/e2e`        | `@changebook/e2e`     | The end-to-end check: Playwright against the built API serving the built web, with the built CLI in a throwaway git repository                          |
| `apps/site`       | `@changebook/site`    | The website (https://changebook.syncrea.ch): Astro + MDX, static; not shipped, deployed by `.github/workflows/site.yml`                                 |
| `plugin/`         | `changebook` plugin   | The Claude Code plugin agents install: the skill and the bundled CLI (`bin/`); the one source of the CLI                                                |

The owner's marketplace lists the plugin with a `git-subdir` source on `plugin/` of `syncrea/changebook`. The owner's
own server and its previews are configured outside this repository; `docs/self-hosting.md` is how anyone runs the
image.

## Commands

Node 24 (`.nvmrc`), dependencies pinned exactly (`.npmrc` has `save-exact`).

```bash
npm install
npm run build        # nx run-many -t build: the format's declarations, plugin/bin/changebook{,-mermaid.mjs}, apps/api/dist, apps/web/dist
npm test             # nx run-many -t test
npm run typecheck    # nx run-many -t typecheck
npm run lint         # ESLint in every project (cached) and on the root scripts
npm run format       # Prettier
npx nx test format                    # one project
npx nx test format -- -t "name"       # one test
npx nx build cli                      # bundles the CLI into plugin/bin/changebook, Mermaid's parser into plugin/bin/changebook-mermaid.mjs and their notices into plugin/THIRD_PARTY_NOTICES.md (all committed)
npx nx build-npm cli                  # the npm package @syncrea/changebook in packages/cli/dist (the CLI, the API with its packages, the web)
npx nx serve api                      # backend on 127.0.0.1:3000 (HOST, PORT), restarts after an edit
npx nx serve web                      # frontend dev server, passes /api on to the backend
npx nx docker-build image             # the container image (needs Docker; add-deployment)
npx playwright install chromium       # once: Playwright's Chromium into its cache folder (~/.cache/ms-playwright)
npm run e2e                           # = npx nx e2e e2e: builds api, web, cli, then a review round and a plan built into v2, end to end
npm run local                         # builds the npm package and serves it on 127.0.0.1:4381 (data in tmp/local), to try the local build
npm run local:open                    # opens the web of `npm run local`, logged in
npm run local:claude                  # Claude Code with this checkout's plugin (skill and CLI), its CLI on the server of `npm run local`
npx nx run-many -t lint typecheck build e2e -p site  # the website: built, and its smoke test
node scripts/make-example.mjs         # remakes examples/hello-bundle{,-v2} and hello-plan{,-v2} from throwaway git repositories
node scripts/make-patch-fixtures.mjs  # remakes the patch parser's fixture (packages/format/fixtures/patch)
node apps/site/screenshots/make.mjs   # remakes the website's screenshots from its demo change (after npx nx build-npm cli)
npx -y @fission-ai/openspec validate --all
npm run check:private                 # fails on private hosts, addresses and home paths (scripts/check-private.mjs)
node scripts/third-party-notices.mjs  # checks the licence of every shipped package against the allowlist
```

Traps:

- `apps/web` follows the Angular CLI's own tsconfig chain and is excluded from `@nx/js/typescript`; its specs run
  under `@angular/build:unit-test`. After changing a project's imports, `npx nx sync` updates the tsconfig
  references.
- `@changebook/format`'s root entry must stay browser-safe: Node modules only under `src/archive/` (lint rule and
  `src/browser.spec.ts`). Spec helpers for every package are in `@changebook/format/testing`.

## Conventions

Adopted from origami, a sibling project of the owner's:

- **`docs/guidelines/typescript.md`, `angular.md` and `testing.md` are the project's guidelines** (origami's rules,
  with changebook's names: shared web parts in `apps/web/src/app/shared`, tokens in `apps/web/src/styles.css`).
- Pure functions over classes (classes only where NestJS or Angular need them), arrow functions, no `enum`,
  `readonly` interface properties, `unknown` over `any`, named exports, barrels only at a library root, JSDoc on
  public APIs, ESM with `.js` in relative imports.
- zod schemas for every external contract (bundle files, API bodies, config). Expected failures return a
  `Result`; unexpected ones throw.
- Tests are `*.spec.ts` next to the source (Vitest, globals on).
- Few dependencies, pure JavaScript, no install scripts; ask the owner before adding one. A shipped dependency's
  licence must be on the allowlist of `scripts/third-party-notices.mjs`.
- Rendered content is untrusted: Markdown and Mermaid from bundles are sanitized, links only to references and
  `http(s)`/`mailto`; the passphrase and tokens never reach logs, files in clear, or error messages.

## Commits

Conventional Commits with the package as scope (`feat(format): ...`, `fix(api): ...`, `docs(openspec): ...`,
`chore: ...`), one concern per commit, committed when build, tests, typecheck and lint are green. The project is
licensed under Apache-2.0 (`LICENSE`); contributions come in under the same licence.

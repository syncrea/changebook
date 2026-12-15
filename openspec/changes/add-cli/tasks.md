# Tasks

Needs `add-bundle-format` merged. Group 1 first; 2 and 3 in parallel (3's specs run against `add-api`'s test app
once that is merged, and against a small fake server of the contract until then).

## 1. The package

- [x] 1.1 `packages/cli` (shape of origami's `packages/commands` + `packages/origami` build): `src/main.ts` with
      commander, esbuild bundle to `plugin/bin/changebook` (executable, committed) with a shebang and the version from
      package.json; a spec that the committed file equals a fresh build and that `plugin/.claude-plugin/plugin.json`
      has the same version; exit codes
      (D11), `lib/git.ts` (runs `git` with argument arrays, never a shell), `lib/bundle-folder.ts` (finding the
      bundle, `.state.json`), `lib/prompt.ts` (hidden input on stderr).
- [x] 1.2 Spec helper: a throwaway repository in a temp folder with commits that produce the example bundle.

## 2. Building and checking (cli-bundles; D2–D7)

- [x] 2.1 `init` (D2, D3) with `.git/info/exclude`.
- [x] 2.2 `add-patch` (D4): git diff, files, list, cleanup, the uncommitted warning.
- [x] 2.3 `add-openspec` (D5) with archived changes.
- [x] 2.4 `refs` (D6), `check` and `pack` (D7).
- [x] 2.5 Specs: every scenario of `cli-bundles`; `init` → write a walkthrough → `check` passes on the example.

## 3. The server commands (cli-server; D1, D8–D10)

- [x] 3.1 `lib/client.ts`: fetch with the token, `X-Changebook-Cli`, the API-version check against `/api/meta`, the
      contract's schemas on every answer, error mapping to exit codes; `lib/credentials.ts` (environment, token
      exchange and renewal, 0600 file per server).
- [x] 3.2 `login`, `logout`, `publish` (D9), `pull`, `status`, `open`, `self-update` (through `claude plugin …`; verify the exact commands against the
      current Claude Code CLI reference).
- [x] 3.3 `comments` with places and `--wait` (D10), `address`, `reply`, `resolve`, `reopen`.
- [x] 3.4 Specs: every scenario of `cli-server` against the real API (`api-commands.spec.ts`: the built backend as a
      child process, since a package never imports an app; `nx test cli` builds it first); one end-to-end spec: init
      → publish v1 → the owner comments and sends a review (through the API) → `comments --wait` → `address` →
      `publish` v2 → thread resolved in v2. The fake server stays for what only it can stage (the requests on the
      wire, another API version, a publish race).
- [x] 3.5 `packages/cli/README.md`: install, the commands, the flow (the skill links it).

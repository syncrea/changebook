## What

<!-- What this pull request changes, in a few lines. A link to a changebook of the change is welcome. -->

## Why

<!-- The problem it solves, or the issue it closes (Closes #…). -->

## OpenSpec

<!-- The OpenSpec change it builds (`openspec/changes/<name>`, tasks ticked), or "none" for a fix that changes no requirement. -->

## Checks

- [ ] `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`
- [ ] `npx nx build cli` committed if `packages/cli` or `packages/format` changed (`plugin/bin/`, `plugin/THIRD_PARTY_NOTICES.md`)
- [ ] `npm run e2e` (for changes to the API, the web or the CLI)
- [ ] `npx nx smoke image` (for changes to the image)
- [ ] `npx -y @fission-ai/openspec validate --all` and `npm run check:private`
- [ ] Conventional Commits with the package as scope, one concern per commit

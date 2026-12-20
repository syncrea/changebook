# Proposal: one image, a stack on the LAN server, previews

## Why

changebook runs where the owner's other internal tools run: as a Docker Compose stack on the LAN server, behind its
Caddy proxy with the wildcard certificate, at `changebook.` on the owner's LAN domain, its data in a folder the
nightly backup takes. Branches of changebook itself should be tried as previews, like origami's.

## What Changes

- **`apps/image`**: one container image (`changebook`) with the API and the web's files (the CLI ships in the agent plugin);
  Node 24 slim,
  a non-root user, `/data` as the data folder, a health check; an Nx target `docker-build` and a smoke check that
  starts the image, logs in, publishes the example bundle and reads it back.
- **Registry and updates**: pushed to the owner's registry as `changebook:latest`; the stack updates through
  its own Watchtower (scope `changebook`, every 300 s, like `stacks/math`).
- **The stack** in the owner's server repository: `stacks/changebook/compose.yaml` with the proxy labels, the data
  folder, the passphrase from the server's SOPS secrets, a memory limit.
- **A preview template** `changebook` (first `previews/changebook/` in the same repository, now kept by the previews
  service), with its own passphrase secret and a seed that publishes the example bundle, so a preview has something to
  look at; a branch is previewed with `previews up <name> --template changebook`.

## Capabilities

### New Capabilities

- `deployment`: the image, its configuration, the stack, the preview, the smoke check.

### Modified Capabilities

None.

## Impact

- New `apps/image` (Dockerfile, `smoke.mjs`, project targets). New files in the owner's server repository
  (`stacks/changebook/`, `previews/changebook/`, `secrets.example.env` names, the README's stack table). Secrets to
  add by the owner: `CHANGEBOOK_PASSPHRASE`, `PREVIEW_CHANGEBOOK_PASSPHRASE`.
- Depends on `add-api` and `add-web` (builds) and `add-cli` (the smoke check publishes with the built CLI).

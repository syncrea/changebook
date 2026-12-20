# Design: one image, a stack on the LAN server, previews

## Context

The owner's LAN server runs every service as a Compose stack from the owner's server repository
(`stacks/<name>/compose.yaml`), behind caddy-docker-proxy on the external network `proxy` with a wildcard certificate
for the owner's LAN domain; no ports are published. Settings come from `config.env` (`DOMAIN`, `TZ`), secrets from
`secrets.sops.env` rendered into each stack's `.env`. Images live in the owner's registry (`registry.${DOMAIN}`).
Watchtower updates labelled services; a stack that needs fast updates brings its own scoped Watchtower
(`stacks/origami`). Previews are made by the previews service (`stacks/previews`, `https://previews.${DOMAIN}`) from
the templates it keeps (`image: ${PREVIEW_IMAGE}`, label `caddy: ${PREVIEW_HOST}`, an optional seed run once after
the first healthy start); agents drive it with the `previews` CLI of the previews plugin. The nightly backup (restic to the NAS) takes the stacks' `data/`.

## Goals / Non-Goals

**Goals:** one image, one process, one data folder; deploying is pushing an image; a preview of a branch is two
commands; backups need nothing special.

**Non-Goals:** exposure outside the LAN, several replicas, the desktop or any other platform.

## Decisions

### D1 The image

Multi-stage `apps/image/Dockerfile`: a build stage (`node:24-slim`, `npm ci`, `npm run build`) and a runtime stage
(`node:24-slim`, pinned by digest) with only `apps/api/dist` (bundled, `node_modules` pruned to the API's runtime
packages with `npm ci --omit=dev` from a pruned lockfile, as origami's `prune-lockfile`), the web's browser files in
`/app/web`, and the example bundles in `/app/examples` (for the preview seed). The CLI is not in the image: it ships in
the agent plugin (`add-cli` D1). User `node` (uid 1000), `WORKDIR /app`, `VOLUME /data`,
`EXPOSE 8080`, `HEALTHCHECK` with `node -e "fetch('http://127.0.0.1:8080/api/health')…"` (no curl in the image).
Environment defaults: `PORT=8080`, `CHANGEBOOK_DATA=/data`, `CHANGEBOOK_WEB_DIR=/app/web`,
`CHANGEBOOK_TRUST_PROXY=1`, `NODE_ENV=production`. The process listens
on `0.0.0.0` inside the container (the network is the proxy's). `git` is not needed in the image.

Nx targets on `apps/image`: `docker-build` (tags `changebook:dev`) and `smoke` (D5).

### D2 The stack

`stacks/changebook/compose.yaml` in the owner's server repository:

```yaml
services:
  changebook:
    image: registry.${DOMAIN}/changebook:latest
    restart: unless-stopped
    environment:
      CHANGEBOOK_PASSPHRASE: ${CHANGEBOOK_PASSPHRASE}
      TZ: ${TZ}
    volumes:
      - ./data:/data
    mem_limit: 512m
    networks: [proxy]
    labels:
      caddy: changebook.${DOMAIN}
      caddy.reverse_proxy: '{{upstreams 8080}}'
      caddy.encode: zstd gzip
      caddy.request_body.max_size: 30MB
      com.centurylinklabs.watchtower.enable: 'true'
      com.centurylinklabs.watchtower.scope: changebook
  watchtower:
    image: ghcr.io/nicholas-fedor/watchtower:<pinned>
    restart: unless-stopped
    environment:
      WATCHTOWER_SCOPE: changebook
      WATCHTOWER_LABEL_ENABLE: 'true'
      WATCHTOWER_POLL_INTERVAL: '300'
    volumes: [/var/run/docker.sock:/var/run/docker.sock]
    labels:
      com.centurylinklabs.watchtower.scope: changebook

networks:
  proxy:
    external: true
```

`./data` is owned by uid 1000 (`mkdir -p data && chown 1000:1000 data` once). The README of the server repository gets
the stack's row; `secrets.example.env` gets `CHANGEBOOK_PASSPHRASE` (the owner sets its value with `sops`).

### D3 Deploying

From the changebook repository: `npx nx docker-build image && docker tag changebook:dev
registry.${DOMAIN}/changebook:latest && docker push registry.${DOMAIN}/changebook:latest`; Watchtower
picks it up within five minutes (or `docker compose pull && docker compose up -d` in the stack). The first deploy:
render the env, `scripts/check.sh`, `docker compose up -d`. A `docs/deploying.md` in this repository holds these steps
(the server's own rules stay in the server repository's skill). `add-public-release` D4 moves these steps to the
server repository.

A **release** goes out from one commit: bump the version in `packages/cli/package.json` and
`plugin/.claude-plugin/plugin.json`, rebuild `plugin/bin/changebook`, commit and push to `syncrea/changebook` (agents
get the plugin with `changebook self-update`), and build and push the image from the same commit (Watchtower deploys
it). The server and the plugin's CLI then speak the same API version.

### D4 The preview template

The previews service's template `changebook` (first `previews/changebook/` in the server repository, since imported
into the service): `compose.yaml` (`image: ${PREVIEW_IMAGE}`, label `caddy: ${PREVIEW_HOST}`, network `proxy`,
`mem_limit: 512m`, `restart: unless-stopped`, `CHANGEBOOK_PASSPHRASE: ${PREVIEW_CHANGEBOOK_PASSPHRASE}` from the
service's secret store, data in the preview's own folder) and a seed, which after the first healthy start logs in
through the API with the preview passphrase and publishes the example bundles (`hello-bundle` version 1 and 2, copied into the image under
`/app/examples` for this purpose) so the preview shows a change with versions. A branch is previewed with
`docker tag changebook:dev "$(previews image <name> --template changebook)"` (by default
`registry.${DOMAIN}/changebook:preview-<name>`), a push, and `previews up <name> --template changebook`.

### D5 The smoke check

`apps/image/smoke.mjs` (`npx nx smoke image`): builds the image, starts a container with a temp data folder and a test
passphrase, waits for health, logs in, creates a token, publishes the example's version 1 and 2 with `fetch`, reads the
list, a version, a file and the comparison, checks the page's CSP header on `/`, publishes once more with the built CLI
(`node plugin/bin/changebook publish` against the container) to prove the CLI and the server agree, then removes the container. It needs Docker; `npm test` does not run it.

## Risks / Trade-offs

- **Watchtower with `latest`** deploys whatever is pushed → only the owner pushes; previews use their own tags.
- **Data on local NVMe** (`./data`) → in the nightly restic backup with the other stacks; the log is append-only and
  versions are immutable, so a backup taken while running is consistent per file.

## Decided with the owner

1. **Updates** are automatic: the stack's own Watchtower with scope `changebook`, polling every 300 s (as
   `stacks/math`) (D2).
2. **Request size at the proxy**: 30 MB, for the 25 MiB archive limit (D2).

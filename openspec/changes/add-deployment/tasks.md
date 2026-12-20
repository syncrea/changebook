# Tasks

After `add-api`, `add-web` and `add-cli` are merged. Group 1 here; group 2 in the owner's server repository (only
when the owner asks to deploy; secrets are set by the owner).

## 1. The image (this repository)

- [x] 1.1 `apps/image/Dockerfile` (D1) with the pruned runtime packages, the web files, the examples;
      `project.json` targets `docker-build` and `smoke`.
- [x] 1.2 `apps/image/smoke.mjs` (D5).
- [x] 1.3 `docs/deploying.md` (D3, D4): build, tag, push, first deploy, previews.

## 2. The server (the owner's server repository)

- [x] 2.1 `stacks/changebook/compose.yaml` (D2), the README row, `CHANGEBOOK_PASSPHRASE` in `secrets.example.env`;
      `scripts/check.sh` passes.
- [x] 2.2 `previews/changebook/compose.yaml` and `seed.sh` (D4), `PREVIEW_CHANGEBOOK_PASSPHRASE` in
      `secrets.example.env`; since moved into the previews service (template `changebook`, its secret store).
- [ ] 2.3 First deploy with the owner: secrets set, data folder owned by uid 1000, `docker compose up -d`, log in at
      `https://changebook.${DOMAIN}`, publish the example from a workstation with the CLI.

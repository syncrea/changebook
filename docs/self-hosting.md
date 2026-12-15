# Running the changebook server

changebook's server is one container: one Node process that serves the API and the web, as the unprivileged user
`node` (uid 1000), with every piece of state in one folder. The image is published on the GitHub Container Registry as
`ghcr.io/syncrea/changebook`, for `linux/amd64` and `linux/arm64`, tagged with each version (`0.3.0`), its minor line
(`0.3`) and `latest`.

It is made for **one person**, on their own machine or their private network. Read [why not on the internet](#why-not-on-the-internet)
before you make it reachable from anywhere else.

## Docker

```bash
mkdir -p ~/changebook-data
docker run -d --name changebook --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -e CHANGEBOOK_PASSPHRASE='a passphrase of at least 12 characters' \
  -v ~/changebook-data:/data \
  ghcr.io/syncrea/changebook:latest
```

`-p 127.0.0.1:8080:8080` publishes the port on localhost only: without the address, Docker publishes it on every
interface of the machine. The folder must be writable by uid 1000 (`sudo chown 1000:1000 ~/changebook-data` if your
own uid is another, as on some Linux setups; Docker Desktop on macOS and Windows maps it for you).

Open <http://127.0.0.1:8080>, log in with the passphrase, and give your agents `CHANGEBOOK_URL=http://127.0.0.1:8080`
and the passphrase (see [agents.md](agents.md)). Without a passphrase, or with one under 12 characters, the container
stops at once with a message naming the variable.

To see something before your agents publish, the image holds an example change; this publishes it with two versions
and one answered comment (the passphrase on stdin, never as an argument):

```bash
printf '%s' 'a passphrase of at least 12 characters' | docker exec -i changebook node /app/publish-examples.mjs
```

## Docker Compose

`compose.yaml`, with the passphrase in a file next to it (`passphrase.txt`, readable only by you) rather than in the
environment:

```yaml
services:
  changebook:
    image: ghcr.io/syncrea/changebook:latest
    restart: unless-stopped
    ports:
      - '127.0.0.1:8080:8080'
    environment:
      CHANGEBOOK_PASSPHRASE_FILE: /run/secrets/changebook_passphrase
      TZ: Europe/Zurich
    secrets:
      - changebook_passphrase
    volumes:
      - ./data:/data

secrets:
  changebook_passphrase:
    file: ./passphrase.txt
```

```bash
mkdir -p data && sudo chown 1000:1000 data
docker compose up -d
```

## Variables

| Variable                     | Default in the image | What                                                                                                        |
| ---------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------- |
| `CHANGEBOOK_PASSPHRASE`      | (none)               | The one passphrase for the web and the agents, at least 12 characters                                       |
| `CHANGEBOOK_PASSPHRASE_FILE` | (none)               | Instead of the above: a file holding it (a Docker secret); a trailing line break is ignored. Not both       |
| `CHANGEBOOK_DATA`            | `/data`              | The data folder                                                                                             |
| `CHANGEBOOK_WEB_DIR`         | `/app/web`           | The web's files, served by the same process                                                                 |
| `CHANGEBOOK_TRUST_PROXY`     | `1`                  | Take the scheme and the client's address from `X-Forwarded-*`; set `0` when no proxy sits in front          |
| `CHANGEBOOK_MAX_ARCHIVE_MB`  | (25)                 | Lowers the largest bundle archive the server takes; it never raises the format's limit                      |
| `HOST`, `PORT`               | `0.0.0.0`, `8080`    | Where the process listens inside the container; publish the port with Docker, bound to the address you want |
| `TZ`                         | (UTC)                | The server's time zone                                                                                      |

`CHANGEBOOK_TRUST_PROXY` is on in the image so that a TLS proxy in front works out of the box. If the port is reached
directly, without a proxy, set it to `0`, so a client cannot claim another address through a forwarded header.

Changing the passphrase (restart with a new one) logs out every browser and revokes every agent token made with the
old one; agents log in again with the new passphrase.

## The data folder

Everything the server keeps is in `/data` (your `~/changebook-data` or `./data`):

- `auth.json`: the browser sessions and agent tokens, as hashes (never the passphrase or a token in clear);
- `bundles/`: every version of every changebook, the comments, the reviews and their logs;
- `tmp/`: uploads in progress.

Published versions never change, and the logs are only appended to, so the folder can be backed up while the server
runs: copy it with any tool that copies files (`restic`, `borg`, `rsync`, a snapshot). To restore, stop the container,
put the folder back (owned by uid 1000), and start it again.

## Updating

```bash
docker pull ghcr.io/syncrea/changebook:latest
docker rm -f changebook && docker run …   # the same command as above
# or, with Compose:
docker compose pull && docker compose up -d
```

The data folder stays. Pin a version (`ghcr.io/syncrea/changebook:0.3`) instead of `latest` to choose when to take the
next minor version. Update your agents' CLI and skill to the same version (`changebook self-update`): the CLI checks
the server's API version before it publishes and says when one of them is too old.

The image has a health check (`/api/health`); `docker ps` shows `healthy` once the server answers.

## Why not on the internet

changebook version 1 has one passphrase and no user accounts. Anyone who can reach the login page can try the
passphrase (the server limits the attempts, but that is all); anyone who has it sees and changes everything. Bundles
come from your agents and hold your code. Keep the server on `127.0.0.1`, or on a private network or VPN behind a
TLS proxy you trust, and do not publish it on a public address. [SECURITY.md](../SECURITY.md) describes the supported
model and how to report a vulnerability.

## Building the image yourself

From a clone of the repository, with Docker:

```bash
npx nx docker-build image   # builds changebook:dev from apps/image/Dockerfile
npx nx smoke image          # builds the CLI and the image, then runs apps/image/smoke.mjs against it
```

The Dockerfile builds everything inside Docker from the sources: the API and the web, then only the API's runtime
packages from a pruned lockfile, on `node:24-slim` pinned by digest. The image holds the API in `/app/api`, the web in
`/app/web`, the example bundles in `/app/examples`, and `LICENSE`, `NOTICE` and the web's third-party notices in
`/app`. The CLI is not in the image: it ships with the agent plugin.

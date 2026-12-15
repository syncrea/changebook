# syntax=docker/dockerfile:1
#
# The changebook image (add-deployment D1): one Node process that runs the API and serves the web's files, as the
# unprivileged user `node`, with every piece of state under /data.
#
# Build context: the workspace root, limited by apps/image/Dockerfile.dockerignore (`npx nx docker-build image`).
#
# Stages: `build` installs the workspace and builds the API, the web and the API's pruned lockfile; `deps` installs
# only the API's runtime packages from that lockfile; the final stage copies the results onto a clean base.

# node:24-slim, pinned by its multi-architecture index digest. Change the tag and the digest together.
ARG NODE_IMAGE=node:24-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8

# --- build: the whole workspace, the API bundle, the web's browser files, the pruned lockfile --------------
FROM ${NODE_IMAGE} AS build
ENV NX_DAEMON=false \
    NX_NO_CLOUD=true \
    NX_SKIP_NX_CACHE=true \
    NX_TUI=false
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
RUN npx nx run-many -t build -p api web --output-style=static \
  && npx nx run image:prune --output-style=static

# --- deps: the API's runtime packages, nothing else --------------------------------------------------------
# The API bundles the workspace's own libraries (@changebook/*) from source; the pruned lockfile still lists them
# as `workspace_modules/…` so that their third-party dependencies get installed. Each gets a stub package.json
# from its lockfile entry (no source), and the link to it is removed after the install.
FROM ${NODE_IMAGE} AS deps
WORKDIR /app/api
COPY --from=build /src/apps/api/dist/package.json /src/apps/api/dist/package-lock.json ./
COPY apps/image/workspace-stubs.mjs /tmp/workspace-stubs.mjs
RUN node /tmp/workspace-stubs.mjs . \
  && npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
  && rm -rf node_modules/@changebook workspace_modules package-lock.json node_modules/.package-lock.json \
  && npm cache clean --force

# --- the image -------------------------------------------------------------------------------------------------
FROM ${NODE_IMAGE}

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    CHANGEBOOK_DATA=/data \
    CHANGEBOOK_WEB_DIR=/app/web \
    CHANGEBOOK_TRUST_PROXY=1

# Node gives itself half the container's memory (256 MB of the stack's 512 MB); a large version's index needs more
# while it is parsed. A heap of 384 MB in all leaves the rest of the 512 MB to buffers and native memory. Node 24 adds
# three semi-spaces of young space to the old space's limit (64 MB each by default, 192 MB): 336 MB of old space and
# 16 MB semi-spaces make the 384 MB.
ENV NODE_OPTIONS="--max-old-space-size=336 --max-semi-space-size=16"

WORKDIR /app
COPY --from=deps --chown=root:root /app/api/node_modules /app/api/node_modules
COPY --from=build --chown=root:root /src/apps/api/dist/main.js /app/api/main.js
COPY --from=build --chown=root:root /src/apps/web/dist/browser /app/web
# The licence, the notice and the web's third-party notices (add-public-release D2); the API's packages keep their own
# licence files in node_modules.
COPY --from=build --chown=root:root /src/LICENSE /src/NOTICE /app/
COPY --from=build --chown=root:root /src/apps/web/dist/3rdpartylicenses.txt /app/THIRD_PARTY_NOTICES-web.txt
# The example bundles, to seed a preview or a fresh server with something to look at, and the script that publishes
# them.
COPY --from=build --chown=root:root /src/examples/hello-bundle /app/examples/hello-bundle
COPY --from=build --chown=root:root /src/examples/hello-bundle-v2 /app/examples/hello-bundle-v2
COPY --chown=root:root apps/image/publish-examples.mjs /app/publish-examples.mjs
# The API is an ES module; its package.json says so (and nothing else). Everything under /app belongs to root and
# is read-only for `node`; /data is the one folder it writes.
RUN printf '{ "type": "module", "private": true }\n' > /app/api/package.json \
  && mkdir -p /data && chown node:node /data

USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "/app/api/main.js"]

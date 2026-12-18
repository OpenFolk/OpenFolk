# Backend image: a machine that never sleeps, e.g. on a server. The build context is the repo root, because
# shared/ lives next to local/; local/Dockerfile.dockerignore replaces the root .dockerignore for this build.
#
#   docker build -f local/Dockerfile -t openfolk-local .
#
# Three places hold state and belong on volumes: /home/node (the sign-ins of Claude, Codex, Copilot, Cursor,
# Antigravity and OpenCode, plus the Cursor and Antigravity programs), /data (DATA_DIR: bots, history, knowledge) and /work
# (ALLOWED_ROOTS: the folders the bots work in).
FROM node:22-bookworm-slim

# gosu: the entrypoint hands the volumes to "node" and then drops root. git: the bots' repositories. tini: PID 1, so
# dead children (Xvfb, a browser, an engine) are reaped instead of staying zombies (#118).
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl git gosu openssh-client tini \
    && rm -rf /var/lib/apt/lists/*

# The bots' browser and the sign-in to Claude with the subscription from the app (local/src/claude-view-login.ts):
# Chromium on a virtual display (Xvfb, started by the entrypoint), since claude.ai turns headless browsers away.
# About 400 MB; `--build-arg BROWSER=0` leaves it out (the sign-in then needs an API key or `claude` by hand).
ARG BROWSER=1
RUN if [ "$BROWSER" = "1" ]; then \
        apt-get update \
        && apt-get install -y --no-install-recommends chromium xvfb xauth fonts-liberation fonts-noto-color-emoji \
        && rm -rf /var/lib/apt/lists/*; \
    fi

WORKDIR /app
COPY package.json package-lock.json ./
COPY local/package.json local/
# npm installs the musl builds of the Agent SDK and Copilot next to the glibc ones (~0.4 GB); this image is glibc
# (bookworm), so they are never loaded. Codex ships only a musl binary, it lives inside codex-linux-* and stays.
# The npm cache is cleaned in the same layer, otherwise it stays in the image (~0.7 GB after npm ci).
# `claude` (the CLI for the one-time sign-in) is the native binary the Agent SDK bundles, linked instead of a second
# global install of @anthropic-ai/claude-code (~260 MB): same version by construction, the sessions run on it anyway.
RUN npm ci -w local --omit=dev --no-audit --no-fund \
    && npm cache clean --force \
    && rm -rf node_modules/@*/*musl* node_modules/opencode-*-musl \
    && bin=$(ls node_modules/@anthropic-ai/claude-agent-sdk-linux-*/claude | head -n 1) \
    && test -x "$bin" \
    && ln -s "/app/$bin" /usr/local/bin/claude \
    && claude --version
COPY shared ./shared
COPY local/src ./local/src
COPY local/tools ./local/tools
COPY local/tsconfig.json ./local/
COPY local/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# Claude's sign-in typed in a terminal of the container, the way from a phone or tablet (claude-login-cli.ts)
COPY local/openfolk-login.sh /usr/local/bin/openfolk-login

ENV NODE_ENV=production
# gosu keeps the environment, so the home of "node" must be explicit: the engines store their sign-ins there
ENV HOME=/home/node
ENV DATA_DIR=/data
# The setup checklist shows the docker compose commands instead of the ones for a terminal
ENV OPENFOLK_CONTAINER=1
ENV ALLOWED_ROOTS=/work
# A container neither shuts down nor signs in a Windows user
ENV SHUTDOWN_METHOD=none
ENV AUTOLOGON_METHOD=none
# The global CLI must not replace itself under /usr/local; updates come with the image
ENV DISABLE_AUTOUPDATER=1
RUN chmod +x /usr/local/bin/docker-entrypoint.sh /usr/local/bin/openfolk-login &&mkdir -p /data /work && chown node:node /data /work
VOLUME ["/home/node", "/data", "/work"]

ENTRYPOINT ["tini", "--", "docker-entrypoint.sh"]
CMD ["node", "local/src/index.ts"]

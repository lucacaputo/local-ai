# Agent sandbox image (TASK-041, decision-010/011): OpenClaw with Chromium, a shell and the office file libraries.
# One container per user; the container is the sandbox, so OpenClaw's own tool sandbox stays off.
# Built by scripts\sandbox.ps1 build (context: the repo root, see Dockerfile.dockerignore).

# OpenClaw's own image, extended-stable line, with Playwright's Chromium (Node 24.22.1, Python 3.11, Debian bookworm)
FROM ghcr.io/openclaw/openclaw:2026.9.36-browser@sha256:3cdd7bcfb9c04b76a4af7790d2c0a2b241e29a0ebebea11905d0e787568cae76

# install.ps1 compares this label with versions.psd1 (Sandbox.OpenClaw)
LABEL local-ai.openclaw="2026.9.36"
USER root

# Office libraries in a venv on PATH, installed from the hash-locked file with the repo's pinned uv (versions.psd1)
COPY --from=ghcr.io/astral-sh/uv:0.13.1@sha256:4a1f3666816dafadd20ceb71eac9a7d56d7ef30279f7d64048519ab901ada336 /uv /usr/local/bin/uv
COPY sandbox/requirements.txt /opt/sandbox/requirements.txt
RUN uv venv --python /usr/bin/python3 /opt/py \
 && uv pip install --python /opt/py/bin/python --require-hashes --no-deps -r /opt/sandbox/requirements.txt \
 && rm /usr/local/bin/uv

# The browsers move out of /home/node, which becomes the user's volume and would hide them.
RUN mv /home/node/.cache/ms-playwright /opt/ms-playwright && chown -R root:root /opt/ms-playwright && chmod -R a+rX /opt/ms-playwright

# Policy comes from the repo, read-only: the agent runs as node and cannot change its own tools or plugins.
# openclaw.google.json5 is the same plus the Google tools (scripts\sandbox.ps1 picks it for a user who has connected
# Google); local-ai-guard is the browser guard plugin (TASK-044, sandbox/guard).
COPY config/openclaw.json5 config/openclaw.google.json5 /etc/openclaw/
COPY sandbox/guard/openclaw.plugin.json sandbox/guard/package.json sandbox/guard/guard.ts sandbox/guard/guard-rules.ts /etc/openclaw/plugins/local-ai-guard/
# web_search through the user's SearXNG (TASK-058): OpenClaw's own SearXNG plugin, the same version as OpenClaw, from
# npm by URL and checked by sha256 (the tarball npm lists with integrity sha512-i7jMrl2H...LHx0bA==). No dependencies.
ADD --checksum=sha256:5fdbeaa4d278627561612c1235112de17bc6a0dfb0d704db1bfa0c4aa3d888f9 \
    https://registry.npmjs.org/@openclaw/searxng-plugin/-/searxng-plugin-2026.9.36.tgz /tmp/searxng-plugin.tgz
RUN mkdir -p /etc/openclaw/plugins/searxng \
 && tar xzf /tmp/searxng-plugin.tgz -C /etc/openclaw/plugins/searxng --strip-components=1 --no-same-owner \
 && rm /tmp/searxng-plugin.tgz \
 && chown -R root:root /etc/openclaw \
 && chmod 0444 /etc/openclaw/*.json5 /etc/openclaw/plugins/local-ai-guard/* \
 && chmod 0555 /etc/openclaw /etc/openclaw/plugins /etc/openclaw/plugins/local-ai-guard \
 && find /etc/openclaw/plugins/searxng -type d -exec chmod 0555 {} + \
 && find /etc/openclaw/plugins/searxng -type f -exec chmod 0444 {} + \
 && mkdir -p /home/node/work && chown node:node /home/node/work

ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright \
    PATH=/opt/py/bin:$PATH \
    OPENCLAW_CONFIG_PATH=/etc/openclaw/openclaw.json5 \
    OPENCLAW_CONFIG_READONLY=1 \
    OPENCLAW_STATE_DIR=/home/node/.openclaw
# The shell, Python and web_fetch go out through the gate (TASK-042); there is no other route.
ENV HTTP_PROXY=http://gate:3128 HTTPS_PROXY=http://gate:3128 http_proxy=http://gate:3128 https_proxy=http://gate:3128 \
    NO_PROXY=localhost,127.0.0.1,::1,.test no_proxy=localhost,127.0.0.1,::1,.test
# ClawHub, OpenClaw's skill and plugin hub: plugins and skills come only from the image's allowlist, so its default
# address points at a closed local port and its telemetry is off. One startup request to clawhub.ai still goes out
# (its caller names the address itself); the gate lets it through like any public site (TASK-042 notes).
ENV OPENCLAW_CLAWHUB_URL=http://127.0.0.1:9 CLAWHUB_DISABLE_TELEMETRY=1

USER node
WORKDIR /home/node/work
EXPOSE 18789
# Same check and timings as the base image, by absolute path: its own is relative to /app, the old WORKDIR
HEALTHCHECK --interval=3m --timeout=10s --start-period=15s --retries=3 CMD ["node", "/app/dist/docker-healthcheck.js"]
# The image's own entrypoint runs `openclaw doctor --fix` first, which needs a writable config; with the config
# pinned read-only the gateway starts directly. On a version bump, run doctor once without OPENCLAW_CONFIG_READONLY.
ENTRYPOINT ["tini", "-s", "--"]
CMD ["node", "/app/openclaw.mjs", "gateway"]

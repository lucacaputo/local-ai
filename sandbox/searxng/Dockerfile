# A user's web search (TASK-058): SearXNG in a container of its own on the sandbox network, reached by the sandbox
# through the gate as searxng:8080 (GATE_SERVICES) and used by OpenClaw's web_search (@openclaw/searxng-plugin).
# Its engine traffic goes out through the gate too (settings.yml, outgoing.proxies), so it reaches public addresses on
# 80/443 only and every connection is in the gate's log. The image's own entrypoint runs as root (chown, settings
# from a template, update-ca-certificates); this one runs granian directly as searxng, with the settings baked
# read-only outside the image's VOLUME folders, which scripts\sandbox.ps1 covers with tmpfs.
# Built by scripts\sandbox.ps1 build (context: this folder); started by scripts\sandbox.ps1 start for every user.
FROM searxng/searxng:2026.12.12-24d2ed53d@sha256:2c7656ab9a5f6d50783c9345174d126c070de859ac784045b603b90db7effcd0
USER root
RUN install -d -m 0555 /etc/local-ai
COPY --chown=root:root --chmod=0444 settings.yml /etc/local-ai/settings.yml
LABEL local-ai.searxng="2026.12.12-24d2ed53d"
ENV SEARXNG_SETTINGS_PATH=/etc/local-ai/settings.yml
USER searxng
EXPOSE 8080
ENTRYPOINT ["/usr/local/searxng/.venv/bin/granian", "searx.webapp:app"]

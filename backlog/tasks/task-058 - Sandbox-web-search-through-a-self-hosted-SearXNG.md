---
id: TASK-058
title: 'Sandbox: web search through a self-hosted SearXNG'
status: Done
assignee:
  - '@claude'
created_date: '2026-12-12 16:33'
updated_date: '2026-12-13 21:37'
labels:
  - sandbox
milestone: m-6
dependencies: []
references:
  - sandbox/gate/gate.ts
  - scripts/sandbox.ps1
  - config/openclaw.json5
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
ordinal: 58000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The sandbox has no web_search tool, so the agent searches by opening Google or Bing in headless Chromium, and the engines answer with captchas almost every time (owner, 2026-12-12). The owner chose a self-hosted SearXNG over a paid search API: no account, no key. OpenClaw 2026.9.36 supports SearXNG as a web_search provider through the official plugin @openclaw/searxng-plugin, which calls the SearXNG JSON API. Following decision-015/016, a helper service runs in a container of the user own, outside the sandbox, on the user sandbox network only, reached through the gate as an exact host:port; anything on that network is reachable by the agent shell too, so only server-side limits count. Open points to check first: the plugin version and integrity for 2026.9.36; whether OpenClaw accepts an http:// base URL for a host that resolves to the gate placeholder address 198.18.0.1; whether the SearXNG image runs read-only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Each user sandbox start also starts a SearXNG container of that user own, on the user sandbox network only, with no published port and a read-only root; stop, reset and status cover it
- [x] #2 SearXNG sends all its engine traffic through the gate, so it reaches public addresses on 80/443 only and each connection appears in the gate log
- [x] #3 The SearXNG image and the OpenClaw plugin are pinned (image digest, plugin version and integrity) and recorded in versions.psd1; the plugin is baked read-only like local-ai-guard
- [x] #4 In the Control UI the agent answers questions that need search with web_search results from SearXNG, without opening a search engine in the browser, on 5-10 everyday queries in Italian and English
- [x] #5 test-sandbox.ps1 checks the SearXNG reachability rules, and the README and doc-004 describe the search route
- [x] #6 The sandbox reaches SearXNG through the gate (one exact host:port) and other ports on that host are refused; reaching it directly on the shared sandbox network is accepted, as with gws (decision-016; owner, 2026-12-12), because SearXNG itself has no way out but the gate
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Spikes: plugin version/deps/integrity for OpenClaw 2026.9.36; does OpenClaw accept http://searxng:8080 (resolves to the gate placeholder 198.18.0.1); does the SearXNG image run read-only, which paths need tmpfs.
2. SearXNG image (sandbox/searxng: Dockerfile pinned by digest, settings.yml with json format, limiter and image proxy off, outgoing proxy gate:3128) and container in sandbox.ps1 (build/start/stop/reset/status, searxng:8080 in GATE_SERVICES), versions.psd1.
3. Sandbox image: plugin baked read-only under /etc/openclaw/plugins/searxng; openclaw.json5: web_search allowed, provider searxng, baseUrl.
4. test-sandbox.ps1 probes; end-to-end chat queries (IT/EN); tune engines from the gate log; guard steering line only if the model still searches in the browser.
5. README and doc-004.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Step 1 spikes (2026-12-12):
- Plugin: @openclaw/searxng-plugin@2026.9.36 matches the sandbox OpenClaw exactly (peer openclaw >=2026.9.36; later versions need >=2026.11.4). No runtime dependencies. Integrity sha512-i7jMrl2HGJ6Uazh2O6NIdjuKe+OT/Dl520HJYYeeJtb/ZyF7aqz2RysosB7On6KJQ8PZ0jl6HyTA0T3iLHx0bA==, 45 KB tarball, dist/ is plain JS.
- http base URL: accepted. The plugin requires http hosts to resolve only to private addresses; inside the sandbox every name resolves to the gate placeholder 198.18.0.1, which OpenClaw counts as special-use (private). Tested in openclaw-owner with the SDK: assertHttpUrlTargetsPrivateNetwork("http://searxng:8080/") passes, and withSelfHostedWebSearchEndpoint goes through the env proxy (gate log: CONNECT gws:8000 reason service, used as stand-in). So no gate change beyond GATE_SERVICES.
- SearXNG image: searxng/searxng 2026.12.12-24d2ed53d, sha256:2c7656ab9a5f6d50783c9345174d126c070de859ac784045b603b90db7effcd0. Default entrypoint runs as root (chown, writes settings, update-ca-certificates) and VOLUME /etc/searxng, /var/cache/searxng. Works read-only when: settings baked at /etc/local-ai/settings.yml (dir 0555, file 0444; COPY --chmod on a new dir strips x, so create it with install -d first), SEARXNG_SETTINGS_PATH set, USER searxng, entrypoint granian directly, tmpfs on /etc/searxng and /var/cache/searxng (uid 977) and /tmp, secret from SEARXNG_SECRET. Throwaway run on openclaw-owner-net with outgoing.proxies all:// -> http://gate:3128: queries in IT and EN returned 27 results each (duckduckgo, google cse); engine traffic visible in the gate log (html.duckduckgo.com, cse.google.com, www.google.com on 443, reason public). radio browser engine fails init (does its own DNS lookup); disable it. Throwaway container and image removed.

Step 2: sandbox/searxng (Dockerfile pinned to searxng/searxng:2026.12.12-24d2ed53d by digest, settings.yml, .dockerignore); sandbox.ps1 builds local-ai/searxng and starts openclaw-<user>-searxng (alias searxng, sandbox net only, read-only, tmpfs on /tmp, /etc/searxng, /var/cache/searxng, 512m, new SEARXNG_SECRET each start), adds searxng:8080 to GATE_SERVICES, and covers it in stop, status and Remove-Container (no volume, so reset needs nothing); versions.psd1 Sandbox.Searxng/SearxngVersion; install.ps1 checks the label. Checked: image built, a container with the same flags runs as searxng with an empty docker diff and no anonymous volumes, IT/EN queries return 25 results (duckduckgo, google cse). Not yet run through sandbox.ps1 start (the owner sandbox was in use). Wikipedia, Wikidata and OpenStreetMap stay off: they require general.contact_url. The ClearURLs tracker list download fails (it does not use the proxy); harmless warning.

Contact: SearXNG puts general.contact_url in the User-Agent of wikipedia, wikidata and openstreetmap only (Wikimedia/OSM policy) and leaves them off without it. sandbox.ps1 passes it as SEARXNG_CONTACT_URL from <root>\searxng-contact.txt (outside the repo), if that file exists. Tried with a contact: the engines work, but they return infoboxes, which the OpenClaw plugin ignores (it reads results only), so the owner chose to leave them off (file deleted, 2026-12-12).
Engine check (2026-12-12, home IP, through the gate, each engine alone, one IT and one EN query, 2 s apart; about 30 searches from this IP in the previous 20 min):
- answered both: bing 10/10, yahoo 7/7, yandex 15/15, google cse 20/20, mwmbl 7/101
- answered once, then blocked: google (access denied), gmx (CAPTCHA)
- blocked at once: brave and privacywall (too many requests), qwant (access denied), yep (HTTP error); duckduckgo web 0 results
- duckduckgo: CAPTCHA by now (answered the first ~12 searches)
- mojeek, startpage: inactive in SearXNG defaults on purpose (proof-of-work captchas); left off.
Defaults on: duckduckgo and google cse only.

Engines: bing, yahoo and mwmbl enabled in settings.yml (owner, 2026-12-12), on top of duckduckgo and google cse. Rebuilt and checked: an IT and an EN query got 68 and 39 results from all five engines, none unresponsive (duckduckgo answering again after its CAPTCHA pause). Yandex not added: asked the owner to confirm, as queries would go to a Russian company.

Step 3: sandbox/Dockerfile fetches searxng-plugin-2026.9.36.tgz from the npm registry with ADD --checksum=sha256:5fdbeaa4... (the tarball npm pack verified against the sha512 integrity), extracts it to /etc/openclaw/plugins/searxng, root-owned, files 0444, dirs 0555. config/openclaw.json5: web_search in tools.allow, tools.web.search.provider searxng, plugins.allow + load.paths + entries.searxng (baseUrl http://searxng:8080); openclaw.google.json5 inherits it. Checked on a test build (tag removed afterwards): config validate passes; plugins list/inspect show searxng enabled from dist/index.js, version 2026.9.36, capability web-search: searxng; the plugin folder is not writable. Pre-existing, not from this task: config validate warns "plugins.allow: plugin not found: bundle-mcp".

Step 4 (part): sandbox.ps1 build + start done; all containers up. test-sandbox.ps1 gained SearXNG probes and host checks; all pass except the first expectation that the sandbox cannot reach SearXNG directly: Docker embedded DNS (127.0.0.11) answers container names on the network with real addresses (searxng, gws, google, gate), so the shell reaches them directly, as decision-016 already states for gws. Owner accepted it (2026-12-12): the test now expects the direct reach and AC #3 was reworded.

Step 4: test-sandbox.ps1 all checks pass (17 existing + 4 SearXNG probes + 4 host checks; SearXNG logs added to the secrets-in-logs check). End-to-end on Qwen4 (local-coder) through openclaw agent --session-key agent:main:t058-*, 8 everyday questions (IT: Raspberry Pi 5 price and shops, weather in Bologna tomorrow, Vatican Museums December hours, train strike news; EN: latest PostgreSQL release, systemd unit tutorial, Python 3.14 features, latest F1 champion): 8/8 called web_search, 0 browser calls, 0 tool failures; 4 also used web_fetch to confirm on the source page; 2 used exec only to grep a fetched page (/tmp/openclaw-web-fetch-*.log). Answers were on topic with sources; second batch took 5-13 s each. No guard steering line needed.

Step 5 (docs): README Agent sandbox gains a Search bullet; the Network bullet no longer says the gate is the only other container; build/start comments, tool and plugin lists, Where things live (settings.yml, optional searxng-contact.txt) and Pinned versions (SearXNG, plugin) updated. doc-004 gains the section "Search through a self-hosted SearXNG (TASK-058, m-6)" with the decision, engine choices and evidence.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The sandbox agent now searches with web_search through a SearXNG of its own instead of opening search engines in the browser, where they answered with captchas.

What changed:
- sandbox/searxng: official image pinned by digest plus a baked settings.yml (JSON on, limiter and image proxy off, all engine traffic through gate:3128; bing, yahoo and mwmbl on; radio browser, ahmia and torch removed).
- sandbox.ps1 builds and starts openclaw-<user>-searxng (sandbox network only, no published port, read-only, non-root, 512 MB, new secret each start, optional contact file), adds searxng:8080 to GATE_SERVICES, and covers it in stop, reset and status. versions.psd1 and install.ps1 pin and check it.
- sandbox/Dockerfile bakes @openclaw/searxng-plugin 2026.9.36 read-only, checked by SHA-256; config/openclaw.json5 allows web_search with SearXNG as provider.
- test-sandbox.ps1 checks reach through the gate, refused ports, network, published ports, read-only/user, no way around the gate, and logs. README and doc-004 describe the route and decisions.

Verification: test-sandbox.ps1 all checks passed; 8/8 IT/EN everyday questions used web_search, none opened a search engine in the browser, no tool call failed.

Accepted: direct reach on the shared network, as with gws (owner, 2026-12-12). Open: engines may start blocking the home address; the gate log shows which hosts SearXNG reaches.
<!-- SECTION:FINAL_SUMMARY:END -->

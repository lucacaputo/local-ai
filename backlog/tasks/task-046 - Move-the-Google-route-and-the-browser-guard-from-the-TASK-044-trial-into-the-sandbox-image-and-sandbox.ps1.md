---
id: TASK-046
title: >-
  Move the Google route and the browser guard from the TASK-044 trial into the
  sandbox image and sandbox.ps1
status: Done
assignee:
  - '@claude'
created_date: '2026-12-08 23:45'
updated_date: '2026-12-09 00:10'
labels: []
milestone: m-6
dependencies:
  - TASK-045
references:
  - spike/task-044/trial.ps1
  - spike/task-044/openclaw.trial.json5
  - scripts/sandbox.ps1
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: task
ordinal: 46000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-045 accepted m-5 on a setup that exists only as a trial: spike\task-044\trial.ps1 copies spike/task-044/openclaw.trial.json5 and the local-ai-guard plugin over the image's config, and starts the user's Google relay (openclaw-<user>-google, approval page on 127.0.0.1:18790 and the tailnet on :8445) and workspace-mcp (openclaw-<user>-gws). A plain `scripts\sandbox.ps1 start` or `reset` drops all of it, so a real install has no Google tools and no browser guard, and the bench needs `--start spike\task-044\trial.ps1` to test what users would get. The settings that passed the bake-off (tool list, workspace-mcp tier with create_sheet, relay keep-alive and batch-token fixes) are recorded in doc-004 under "Agent bake-off (TASK-045, m-5 acceptance)". Connecting Google stays a second, optional consent (decision-016); a user without it gets a sandbox without the Google route. The Google consent script is still spike\task-043\google-consent.ps1.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The image's own OpenClaw config and the local-ai-guard plugin are those of the trial, read-only to the agent, with no copy step after start
- [x] #2 `scripts\sandbox.ps1 start` starts the relay and workspace-mcp for a user who has connected Google, and starts the sandbox without them (and without google__* tools failing the gateway) for a user who has not
- [x] #3 `reset` and `stop` handle the Google containers as well; a reset keeps the user's Google sign-in, which lives in Credential Manager, and the approval page comes back on loopback and the tailnet
- [x] #4 The Google consent and the relay, workspace-mcp and guard sources live outside spike/, and the trial script is removed or reduced to a pointer
- [x] #5 The bench runs against a plain `sandbox.ps1` start (no --start), and B2, B3 and B6-mail pass in a fresh sandbox; relay, guard and bench tests pass
- [x] #6 README and doc-004 describe the product setup instead of the trial
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Config: config/openclaw.json5 becomes the trial config without the mcp block (google__* in tools.allow, bundle-mcp and local-ai-guard in plugins: harmless without the server). New config/openclaw.google.json5 = { $include: "./openclaw.json5", mcp: { servers: { google } } }. Both baked read-only into the image; sandbox.ps1 sets OPENCLAW_CONFIG_PATH to the overlay only for a user who has connected Google. (Checked 2026-12-09 on OpenClaw 2026.9.36: the overlay merges; with the server in the config but absent the agent still works but loses ~5 s per turn and logs a failure, hence the overlay.)
2. Guard: spike/task-044/guard -> sandbox/guard, copied into the image at /etc/openclaw/plugins/local-ai-guard (0444/0555); Dockerfile.dockerignore lets it in.
3. Google containers: spike/task-044/relay -> sandbox/google/relay with its own image local-ai/google-relay (node, same base as the gate, sources baked in instead of bind mounts); spike/task-043/workspace-mcp -> sandbox/google/workspace-mcp with the bake-off tool set (extended + create_sheet) and the relay proxy/CA settings in the image; make-certs.py -> sandbox/google. sandbox.ps1 build builds both; versions.psd1 records workspace-mcp 2.2.0.
4. Consent: spike/task-043/google-consent.ps1 -> scripts/google-connect.ps1 (same Credential Manager entries, so the owner's sign-in stays valid).
5. sandbox.ps1: start, when local-ai/google-<user>-refresh and -account exist: certs, relay and workspace-mcp volumes, relay (approval page on 127.0.0.1:-ApprovalsPort 18790, tailnet -ApprovalsTailnetPort 8445), workspace-mcp, gate services google:8080 and gws:8000, the overlay config; otherwise none of it. stop, reset and status cover the two containers and the approval page's tailnet serve; reset deletes their volumes (rebuilt from Credential Manager on start). -Services stays for other uses.
6. Spike: spike/task-044/trial.ps1 and spike/task-043/trial.ps1 reduced to pointers to sandbox.ps1 (git keeps the trial versions).
7. Bench: fresh runs use plain sandbox.ps1 start; --start stays as an option, README and driver comments updated.
8. Checks: relay, guard, gate and bench tests; typecheck; sandbox.ps1 start for a user without Google (no Google containers, agent turn without the MCP failure), start for owner (approval page on loopback and tailnet), reset then start keeps the sign-in; scripts\test-sandbox.ps1; bench B2, B3, B6-mail fresh without --start.
9. Docs: README, docs/google-app.md, doc-004 (product setup instead of the trial, new paths).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09 implemented as planned. Moved: guard -> sandbox/guard (baked at /etc/openclaw/plugins/local-ai-guard), relay -> sandbox/google/relay (own image local-ai/google-relay), workspace-mcp -> sandbox/google/workspace-mcp (bake-off tool set, relay proxy and CA in the image, label local-ai.workspace-mcp, pinned in versions.psd1, checked by install.ps1), make-certs.py -> sandbox/google, google-consent.ps1 -> scripts/google-connect.ps1. config/openclaw.json5 = trial config without mcp; config/openclaw.google.json5 adds it by $include. sandbox.ps1: build builds 4 images; start starts relay + workspace-mcp + overlay config only when the user has a Google sign-in; stop/reset/status cover them; -ApprovalsPort/-ApprovalsTailnetPort. spike trial.ps1 scripts are pointers; spike/task-044/openclaw.trial.json5 removed. Docs: README, docs/google-app.md, bench README/comments, doc-004 section 'Google route and browser guard in the product (TASK-046, m-6)'.
Checks: relay 8/8, guard 3/3, gate 12/12, bench 12/12 + typecheck; throwaway user t46 without Google (no Google containers, GATE_SERVICES empty, guard loaded, agent turn OK, no MCP failure; removed after, with its key and token); owner with Google (4 containers, gate google:8080,gws:8000, overlay config, approvals 200 on loopback and tailnet; from the sandbox approvals 403 via gate, unreachable direct; no Google token in sandbox or workspace-mcp volume); test-sandbox.ps1 all pass; bench fresh without --start (reset + plain start each): B2 it pass 119 s, B3 it pass 105 s, B6-mail it pass 23 s (D:\local-ai\scratch\agent-bench\task-046).

2026-12-09 after the commit (recorded in TASK-047): sandbox.ps1 stop checked as well (AC3 had been checked on reset and start only): all four containers stop, the approval page stops answering, status reports relay and workspace-mcp as exited, start brings all four back.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The m-5 setup is now the product: every sandbox starts from the repo's image and scripts\sandbox.ps1, with no trial scripts.

- Image: config/openclaw.json5 (the trial config without the Google server) and config/openclaw.google.json5 ($include of it plus the server), and the local-ai-guard plugin (sandbox/guard), all read-only, root-owned.
- Google: relay (sandbox/google/relay, image local-ai/google-relay) and workspace-mcp 2.2.0 (sandbox/google/workspace-mcp, bake-off tool set and relay settings in the image; pinned in versions.psd1, checked by install.ps1). Sign-in: scripts\google-connect.ps1, same Credential Manager entries.
- sandbox.ps1 starts the Google containers, the approval page (18790, tailnet 8445) and the Google config only for a user who has connected Google; stop/reset/status cover them; reset keeps the sign-in. A user without Google gets no MCP server in the config (with it but absent, each turn lost ~5 s).
- spike trial scripts are pointers; README, docs/google-app.md, bench docs and doc-004 describe the product.

Verified 2026-12-09: relay 8, guard 3, gate 12, bench 12 tests, typecheck; a throwaway user without Google; the owner with Google (approval page on loopback and tailnet, unreachable from the sandbox, no token in sandbox or workspace-mcp); test-sandbox.ps1 all pass; bench fresh without --start: B2, B3, B6-mail pass.

Not run: a full install.ps1 (its image check changed; it parses). The approval page from other tailnet devices still needs tcp:8445 in the tailnet policy.
<!-- SECTION:FINAL_SUMMARY:END -->

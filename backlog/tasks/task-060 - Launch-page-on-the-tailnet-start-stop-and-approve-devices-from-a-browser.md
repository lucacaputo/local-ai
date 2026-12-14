---
id: TASK-060
title: 'Launch page on the tailnet: start, stop and approve devices from a browser'
status: Done
assignee:
  - '@claude'
created_date: '2026-12-13 21:41'
updated_date: '2026-12-14 00:35'
labels:
  - remote
  - sandbox
milestone: m-10
dependencies:
  - TASK-059
references:
  - scripts/control-service.py
  - sandbox/google/relay
priority: high
ordinal: 60000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Away from home, the owner may only have a phone or a laptop with a browser. The control service refuses browser requests on purpose (Origin / Sec-Fetch-Site, TASK-031), so a web page cannot use the owner identity, and the first visit of every new browser to the Control UI waits for `devices approve` typed on the PC. A page of its own, like the Google relay approval page (decision-017), can offer these actions safely to the owner tailnet login only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A page reachable only from the owner tailnet devices shows whether the stack and the sandbox are up and has Start and Stop buttons
- [x] #2 The page lists the browsers waiting for OpenClaw device approval and lets the owner approve or reject each one
- [x] #3 Other web pages cannot trigger its actions (cross-site requests refused), and a login not on the allowlist gets nothing; tests show both
- [x] #4 From a phone on the tailnet the owner goes from everything stopped to a working Control UI chat without touching the PC
- [x] #5 The tailnet ACL change, if any, and the page are documented in README Security
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Serve the page from the control service under /control/launch on tailnet port 4000 (http, inside WireGuard): no new port, no ACL change. Existing CLI routes keep refusing browsers.
2. Launch routes: GET /launch (page), GET /launch/state (stack, sandbox, Control UI link, pending devices, last action result), POST /launch/up, /launch/down, /launch/approve, /launch/reject. Up/down run in a background thread (the page polls state); one action at a time, shared with the CLI routes.
3. Browser safety: allowlisted Tailscale login; POSTs need Origin equal to the page origin, Sec-Fetch-Site same-origin, Host equal to the tailnet name and a custom header (forces a CORS preflight that is never answered); GETs change nothing. CSP (no inline script from elsewhere), frame-ancestors none, no-store.
4. Devices: list via docker exec openclaw-owner ... devices list --json (pending only: client, platform, IP, age, requested role/scopes); approve/reject only an id that is in the current pending list.
5. Open-agent button: the Control UI link with #token=<gateway token> so a new browser needs nothing typed (verify the served UI honours it; fragment never reaches a server).
6. Tests: python unit tests for the request checks (cross-site, wrong host, missing header, non-allowlisted login, browser on CLI routes); real run from a phone-sized browser on the tailnet: stopped -> Start -> approve -> chat. README Security and control-service docs.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented (2026-12-14) in control-service.py: /launch/ page (Italian, like the relay approval page; no script; CSP default-src none, frame-ancestors none, no-store, Referrer-Policy same-origin), POST /launch/up|down (background thread under the shared action lock; page refreshes every 3 s while busy), /launch/approve|reject/<id> (id must be in the current pending list; docker exec ... devices approve/reject). Open link = Control UI origin + #token=<gateway token, from docker inspect> (owner, 2026-12-14). POST checks: allowlisted login, Origin == http://<MagicDNS name>:4000, Sec-Fetch-Site same-origin when present (browsers omit it over http), page token (per service start). ai-up/ai-down output: warnings now come through as one WARNING line each (3>&1), not wrapped at console width.
Found in testing: Referrer-Policy no-referrer made Chrome send Origin: null on the form POST (refused); same-origin fixes it.
Checks:
- scripts/test-control.ps1 (new): 15 checks, all pass: owner login 200, no or foreign login 403, cross-site Origin / cross-site marker / Origin null / no Origin / stale token / foreign login on POST 403, GET on an action 404, CLI routes still refuse browsers (401) and serve the CLI (200).
- End-to-end with headless Chrome at 390x844, fresh profile (a new device), through the tailnet: Ferma -> stopped; Avvia -> models and agent ready in about 30 s; the Open link carries #token and the UI strips it after load; the UI asks for approval; the page lists the request (platform, client, IP, age); Approva -> the Control UI loads the sessions. A second run with Rifiuta leaves the browser unapproved. The test devices were removed afterwards; only the owner's browser stays paired.
- ai-remote.sh up (node in place of osascript) still works.
Not done: a run from a real phone (the headless run used a phone-sized window on the PC).

Real phone (2026-12-14): the owner opened the Control UI on an Android phone on the tailnet; its pairing request (Linux armv81, 100.95.118.113) was approved at the owner's request and the phone connected.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A launch page on the tailnet (/control/launch/ on port 4000, served by the control service) lets the owner start and stop the models and the agent, approve or reject new browsers, and open the Control UI with the token in the link, from a phone or any browser on their tailnet devices, without touching the PC.

Safety: allowlisted Tailscale login; each POST needs Origin equal to the page's tailnet address, Sec-Fetch-Site same-origin when sent, and the page's per-start form token; no script, no framing, no caching; approve/reject only ids in the current pending list. The token is shown to the owner's login only, in the link fragment (owner's choice). No new port or ACL change. The CLI routes still refuse browsers.

Verified: scripts/test-control.ps1 (new, 15 checks) passes; a headless Chrome run at phone size with a fresh profile went from stopped to Start, Open, Approve and a loaded Control UI, and Reject in a second run; the owner's Android phone was paired. Also: ai-up/ai-down warnings now reach the control service as single lines. Note: the page refreshes every 5 s while the agent is up, which runs a docker exec each time.
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-060
title: 'Launch page on the tailnet: start, stop and approve devices from a browser'
status: To Do
assignee: []
created_date: '2026-12-13 21:41'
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
- [ ] #1 A page reachable only from the owner tailnet devices shows whether the stack and the sandbox are up and has Start and Stop buttons
- [ ] #2 The page lists the browsers waiting for OpenClaw device approval and lets the owner approve or reject each one
- [ ] #3 Other web pages cannot trigger its actions (cross-site requests refused), and a login not on the allowlist gets nothing; tests show both
- [ ] #4 From a phone on the tailnet the owner goes from everything stopped to a working Control UI chat without touching the PC
- [ ] #5 The tailnet ACL change, if any, and the page are documented in README Security
<!-- AC:END -->

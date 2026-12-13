---
id: TASK-059
title: One action starts the AI stack and the sandbox together
status: To Do
assignee: []
created_date: '2026-12-13 21:41'
labels:
  - sandbox
  - remote
milestone: m-10
dependencies: []
references:
  - scripts/control-service.py
  - scripts/sandbox.ps1
  - scripts/ai-up.ps1
priority: high
ordinal: 59000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The stack (ai-up) and the agent sandbox (sandbox.ps1 start) are started separately, and only the stack can be started remotely: the control service runs only ai-up.ps1 and ai-down.ps1 (TASK-025), and the sandbox containers have no restart policy, so after a reboot or a stop the sandbox stays down until someone runs sandbox.ps1 on the PC. Every remote entry point in m-10 (launch page, /openclaw) needs one action that brings up everything the Control UI depends on. Keep the existing rule that nothing starts by itself at boot and that the GPU stays free for games (game guard).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One control-service action (and the matching local command) starts the stack and the owner sandbox, and reports when the Control UI is ready
- [ ] #2 Stopping through the control service stops the sandbox as well as the stack, and a second start or stop while one runs is refused as today
- [ ] #3 The game guard and the no-autostart-at-boot rule still hold
- [ ] #4 Remote start from the Mac (ai-remote.sh) also brings the sandbox up
- [ ] #5 README and the control service docs describe the new behaviour; existing control-service and sandbox tests still pass
<!-- AC:END -->

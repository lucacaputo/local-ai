---
id: TASK-059
title: One action starts the AI stack and the sandbox together
status: Done
assignee:
  - '@claude'
created_date: '2026-12-13 21:41'
updated_date: '2026-12-13 22:12'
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
- [x] #1 One control-service action (and the matching local command) starts the stack and the owner sandbox, and reports when the Control UI is ready
- [x] #2 Stopping through the control service stops the sandbox as well as the stack, and a second start or stop while one runs is refused as today
- [x] #3 The game guard and the no-autostart-at-boot rule still hold
- [x] #4 Remote start from the Mac (ai-remote.sh) also brings the sandbox up
- [x] #5 README and the control service docs describe the new behaviour; existing control-service and sandbox tests still pass
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. ai-up.ps1 brings up the owner sandbox after the stack (new -NoSandbox to skip), also when the stack was already running. A sandbox whose gateway already answers /readyz is left alone (no recreate, so an open chat is not cut); otherwise sandbox.ps1 start runs. Game guard and checks stay before anything starts.
2. If Docker Desktop is installed but not running, ai-up starts it and waits up to 120 s for the engine. If Docker is missing, the images are not built or the sandbox fails, the stack stays up and ai-up prints one plain line saying why the agent is not available (the coding clients still work); success prints the Control UI link.
3. ai-down.ps1 stops the sandbox (sandbox.ps1 stop, volumes kept) before the stack; -NoSandbox to skip; skipped quietly when Docker is not running. ai-up's cleanup on a failed start uses ai-down -NoSandbox so a sandbox that was already running is not touched.
4. control-service.py: /status gains a sandbox field (running / stopped / not created / docker not running); /up and /down need no new route. Check the 300 s timeout against Docker start + stack + sandbox.
5. ai-remote.sh: shows the sandbox line and the Control UI link after up and in status; the up message no longer says about 15 s.
6. Tests: ai-up/ai-down from cold, with stack up, with sandbox up, with Docker stopped; control service /up, /down, /status from the tailnet (ai-remote.sh path via curl); test-sandbox.ps1. README and control-service docs.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented (2026-12-13): stack.ps1 Test-DockerEngine/Start-DockerEngine (starts Docker Desktop, waits up to 120 s); sandbox.ps1 ensure (start unless the gateway answers /readyz); ai-up Start-Agent after the stack and in the already-running branch, -NoSandbox, failure = one line, cleanup uses ai-down -NoSandbox; ai-down stops the sandbox first when Docker runs, -NoSandbox; control-service /status sandbox + control_ui (docker inspect, readyz), ACTION_TIMEOUT 420; ai-remote.sh shows the agent line, client timeout 450. README and docs/remote-client-macos.md updated.
Checks, through the tailnet (control service restarted on the new code):
- up with everything running: 1.7 s, stack and sandbox left alone.
- down: sandbox (and Google containers, searxng, gate) stopped, stack stopped; status sandbox=exited.
- cold up: 35 s, stack healthy, sandbox ready, Control UI link in output and status.
- Docker Desktop stopped: ai-down skips the sandbox quietly; status sandbox=docker not running; ai-remote.sh up (osascript swapped for node in a scratch copy) started Docker Desktop, the stack and the sandbox in 47 s; ai-remote.sh status shows Agent ready + link.
- ai-down/ai-up -NoSandbox leave the sandbox running.
- game guard (test pattern): refuses before anything starts; sandbox stays stopped.
- missing image (searxng tag removed for the test, then restored): stack up, one line "Agent sandbox not started: No image local-ai/searxng yet: scripts\sandbox.ps1 build. The coding clients work without it."
- test-sandbox.ps1: all checks passed.
Not run: ai-remote.sh on a real Mac (same HTTP path, osascript replaced by node for the JSON-to-text step).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
ai-up and ai-down now start and stop the owner's agent sandbox with the model stack, so one action (at the PC, through the control service, or ai-remote.sh on the Mac) brings up everything the Control UI needs.

Changes: ai-up starts Docker Desktop if needed and runs the new sandbox.ps1 ensure (start unless the gateway already answers, so an open chat is not cut); an agent failure leaves the stack up and prints one line; ai-down stops the sandbox first; -NoSandbox on both. The control service reports the sandbox state and Control UI link in /status and allows 420 s per action; ai-remote.sh shows the agent line. README and docs/remote-client-macos.md updated.

Verified through the tailnet: up with all running (1.7 s, nothing restarted), down, cold up (35 s), up with Docker Desktop stopped (47 s via ai-remote.sh), -NoSandbox both ways, game guard refuses before anything starts, missing image keeps the stack up with a clear line; test-sandbox.ps1 all passed. ai-remote.sh was run from WSL with osascript replaced by node, not on the Mac itself.
<!-- SECTION:FINAL_SUMMARY:END -->

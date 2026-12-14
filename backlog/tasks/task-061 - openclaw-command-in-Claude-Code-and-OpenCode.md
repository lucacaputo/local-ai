---
id: TASK-061
title: /openclaw command in Claude Code and OpenCode
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-13 21:41'
updated_date: '2026-12-14 00:46'
labels:
  - clients
  - sandbox
milestone: m-10
dependencies:
  - TASK-059
references:
  - config/claude-settings.json
  - config/opencode.json
  - scripts/mac/setup-client.sh
priority: medium
ordinal: 61000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The owner works mostly in the coding clients (Claude Code and OpenCode, on the PC and on the Mac) and wants to open the agent from there with one command, /openclaw, instead of switching to PowerShell on the PC to start things. The installers already manage both clients settings (config/claude-settings.json, config/opencode.json, scripts/mac/setup-client.sh).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 /openclaw is available in Claude Code and in OpenCode after install.ps1 on the PC and setup-client.sh on the Mac, with no per-project setup
- [ ] #2 It starts the stack and the sandbox when they are down (locally on the PC, through the control service on the Mac) and says when they are ready
- [ ] #3 It opens the Control UI in the default browser, or prints its link when no browser can be opened, and handles the token without printing it to the chat
- [ ] #4 When something fails (PC off, not on the tailnet, Docker not running) it says which and what to do
- [ ] #5 README documents the command
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. scripts/openclaw.mjs (Node, already on the PC and the Mac for OpenCode), the same on every machine; it talks only to the control service on the tailnet, like ai-remote.sh:
   - router URL: LOCAL_AI_ROUTER, else ~/.config/local-ai/router-url (Mac), else the PC's MagicDNS name from tailscale status (PC, WSL);
   - GET /control/status; if models and agent are ready, open the launch page's new /launch/open in the default browser;
   - otherwise POST /control/up (waits up to about 100 s, under the clients' 2-minute shell limit) and then opens /launch/open; if the start is still running it opens the launch page, which shows the progress;
   - no browser (for example over SSH): prints the launch page link instead;
   - clear messages for: not on the tailnet, PC off or asleep, control service missing, login refused, game guard, start failed.
2. control-service.py: GET /launch/open (allowlisted login) redirects to the Control UI with #token when the agent is ready, else to the launch page. The token stays on the PC: the client script never sees it.
3. OpenCode: a "openclaw" command in config/opencode.json whose template runs !`node "{env:LOCAL_AI_REPO}/scripts/openclaw.mjs"`; opencode-local.ps1/.sh set LOCAL_AI_REPO (forward slashes).
4. Claude Code: ~/.claude/commands/openclaw.md (user level, so every project has it), written by install.ps1 on the PC and setup-client.sh on the Mac with the repo path baked in; allowed-tools Bash(node:*); the model only relays the result.
5. Tests: /openclaw in Claude Code and OpenCode on the PC with everything up, with everything stopped, with the control service stopped; script runs from WSL and with LOCAL_AI_ROUTER pointing at a dead host; test-control.ps1 gains /launch/open checks. README and the Mac doc.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented (2026-12-14): scripts/openclaw.mjs (control service over the tailnet; router URL from LOCAL_AI_ROUTER, ~/.config/local-ai/router-url or tailscale status; status -> open /launch/open if ready, else POST /up with a 100 s wait, then open; timeout -> launch page; no browser (SSH, no display) -> prints the launch page link; browser via rundll32 on Windows and WSL, open on the Mac, xdg-open on Linux). control-service GET /launch/open: 303 to Control UI #token when ready, else to the page. OpenCode: command.openclaw in config/opencode.json with {env:LOCAL_AI_REPO}, set by opencode-local.ps1 (forward slashes) and .sh. Claude Code: config/openclaw-command.md template -> ~/.claude/commands/openclaw.md, written by install.ps1 (new Step, only replaces its own file), scripts/install-openclaw-command.sh (WSL, Mac; setup-client.sh calls it). allowed-tools Bash(node:*), PowerShell(node:*): Claude Code on Windows runs the line in PowerShell, so the Bash rule alone asked for approval.
Checks:
- Claude Code -p /openclaw on Windows (claude-local.ps1) and in WSL: opened the agent, answer relays the script output.
- OpenCode run --command openclaw on Windows (opencode-local.ps1): same; control.log shows the status call and /launch/open.
- install.ps1 -CheckOnly: missing -> install -> ok.
- Script, everything stopped (SSH_CONNECTION set): started stack and agent in 38 s, printed the launch page link.
- Control service stopped: "The PC is on, but its control service is not running..."; unknown name: cannot resolve; silent address: "The PC does not answer..."; all exit 2.
- test-control.ps1: 18 checks pass (adds /launch/open: owner 303, foreign or no login 403).
Not tested: the Mac (no Mac here; same script, open instead of rundll32, router URL from setup-client.sh); the game-guard refusal through /openclaw (422 path; same message handling as ai-remote.sh); the 100 s timeout fallback (Docker cold start took 47 s in TASK-059).

Committed and pushed 2026-12-14 before the owner tried it; stays In Progress until the owner has used /openclaw (owner, 2026-12-14).
<!-- SECTION:NOTES:END -->

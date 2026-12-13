---
id: TASK-061
title: /openclaw command in Claude Code and OpenCode
status: To Do
assignee: []
created_date: '2026-12-13 21:41'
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

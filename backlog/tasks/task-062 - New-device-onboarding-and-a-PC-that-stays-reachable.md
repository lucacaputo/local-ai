---
id: TASK-062
title: New device onboarding and a PC that stays reachable
status: To Do
assignee: []
created_date: '2026-12-13 21:41'
labels:
  - remote
  - docs
milestone: m-10
dependencies:
  - TASK-060
priority: medium
ordinal: 62000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Setting up a new device for the agent is spread over README sections and Tailscale steps, and the PC itself can drop off while the owner is away: sleep, or a Windows update reboot that leaves no one logged in (Docker Desktop and the control service run only after logon). Automatic logon would bring it back but stores the password weakly; the owner decides that trade-off in this task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One guide takes a new phone or laptop from nothing to a working Control UI: Tailscale sign-in, the launch page, device approval, the Control UI link and token
- [ ] #2 install.ps1 -CheckOnly reports whether the PC sleeps on AC power, and the guide says how to keep it awake
- [ ] #3 The behaviour after a reboot is decided with the owner and documented (what comes back by itself and what does not)
- [ ] #4 The guide is followed once on a device that was never set up, and the gaps found are fixed
<!-- AC:END -->

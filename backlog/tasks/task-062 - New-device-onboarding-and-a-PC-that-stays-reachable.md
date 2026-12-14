---
id: TASK-062
title: New device onboarding and a PC that stays reachable
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-13 21:41'
updated_date: '2026-12-14 08:58'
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
- [x] #1 One guide takes a new phone or laptop from nothing to a working Control UI: Tailscale sign-in, the launch page, device approval, the Control UI link and token
- [x] #2 install.ps1 -CheckOnly reports whether the PC sleeps on AC power, and the guide says how to keep it awake
- [x] #3 The behaviour after a reboot is decided with the owner and documented (what comes back by itself and what does not)
- [ ] #4 The guide is followed once on a device that was never set up, and the gaps found are fixed
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. install.ps1 -CheckOnly: a line for power (sleep and hibernate timeouts on AC, from powercfg) and for what comes back after a reboot (the owner's chosen setting); warnings when the PC would drop off.
2. Reboot behaviour: the owner's decision, applied by a script or documented as manual steps, and written down (what returns by itself, what does not).
3. docs/new-device.md: phone or laptop from nothing to a chat: install Tailscale, sign in with the owner's account, open the launch page (bookmark / home screen), Avvia, Apri l'assistente, Approva; Mac and coding clients point to remote-client-macos.md and /openclaw; what to do when it fails (PC off, asleep, rebooted, not logged in). README links it.
4. The owner follows the guide once on a device never set up; gaps fixed.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Owner's decision (2026-12-14): after a reboot, only Windows Update restarts bring the PC back by themselves, via "Use my sign-in info to automatically finish setting up after an update" (signs in and locks). Power cuts, crashes and manual restarts wait for a sign-in. Autologon was not chosen. Found: the PC already never sleeps or hibernates on AC; Tailscale is a Windows service (automatic); the control service and Docker Desktop start at sign-in. install.ps1 -CheckOnly now prints power and reboot lines (powercfg AC values, read by position so translated labels do not matter; UserARSO OptOut and the DisableAutomaticRestartSignOn policy) and warns. docs/new-device.md written; README links it.

2026-12-14: the owner turned on the update-restart sign-in setting. Not confirmed with -CheckOnly, at the owner's request. AC4 (the guide followed on a never-set-up device) is still open.
<!-- SECTION:NOTES:END -->

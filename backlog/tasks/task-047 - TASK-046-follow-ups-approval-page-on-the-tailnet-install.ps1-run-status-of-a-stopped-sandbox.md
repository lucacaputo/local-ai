---
id: TASK-047
title: >-
  TASK-046 follow-ups: approval page on the tailnet, install.ps1 run, status of
  a stopped sandbox
status: Done
assignee:
  - '@claude'
created_date: '2026-12-09 00:09'
updated_date: '2026-12-10 08:26'
labels: []
milestone: m-6
dependencies:
  - TASK-046
references:
  - scripts/sandbox.ps1
  - scripts/install.ps1
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: medium
type: task
ordinal: 47000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Loose ends left when TASK-046 moved the Google route into the product (2026-12-09). (1) The approval page is published on the tailnet at https://<pc>.<tailnet>.ts.net:8445, but the tailnet policy has one grant (autogroup:member to autogroup:self on tcp:4000 and tcp:8443, README Security), so a phone or the Mac cannot open it and the user must approve held Google actions at the PC. (2) install.ps1's sandbox image step and its new workspace-mcp version check changed in TASK-046 but were only parsed, never run. (3) `scripts\sandbox.ps1 status` prints an empty address for a stopped sandbox (code TASK-046 did not change). (4) TASK-046's check of `sandbox.ps1 stop`, done after its commit, is not yet in its notes: all four containers stop, the approval page stops answering, status reports relay and workspace-mcp as exited, start brings all four back.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The tailnet policy grants tcp:8445 to the owner's own devices, the approval page opens from another tailnet device (not the PC), and the README Security section lists the grant
- [x] #2 install.ps1 runs to the end on the home PC, its sandbox step reports the four images present (or builds them), and a workspace-mcp label that does not match versions.psd1 is reported as a problem
- [x] #3 `scripts\sandbox.ps1 status` shows the sandbox's address for a stopped sandbox as it does for a running one
- [x] #4 TASK-046's notes record the stop check
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. status: split Invoke-Quiet's joined output before matching ^OPENCLAW_PUBLIC_ORIGIN= (it was empty for running sandboxes too). 2. install.ps1: -CheckOnly, a full run, and a check-only run with a wrong WorkspaceMcpVersion (restored after). 3. TASK-046 notes: the stop check. 4. Tailnet: the owner adds tcp:8445 to the grant in the Tailscale admin console; README Security lists it; open the approval page from a phone or the Mac.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09: status fixed (Invoke-Quiet returns one string, so ^ matched only its first line; the address was empty for running sandboxes as well): now shows https://caps...:8443 running and exited. install.ps1 -CheckOnly: all ok incl. the four sandbox images; full run: 'Nothing to do', exit 0; with WorkspaceMcpVersion 9.9.9 -CheckOnly reports 'sandbox\google\workspace-mcp\Dockerfile is labelled workspace-mcp 2.2.0 but versions.psd1 pins 9.9.9.' (versions.psd1 restored, no diff). TASK-046 notes: stop check added. README Security: grant lists tcp:8445. Waiting on the owner for the tailnet policy change and the check from another device.

OPEN, waiting on the owner (2026-12-09), for AC1:
1. Tailscale admin console (login.tailscale.com/admin/acls; works from a phone browser): in the one grant (autogroup:member -> autogroup:self), add "tcp:8445" next to "tcp:4000" and "tcp:8443".
2. Claude then checks the PC's packet filter (tailscale debug netmap, PacketFilter): today it allows only 4000 and 8443 from the two Macs; after the change 8445 must be listed too.
3. From a Mac on the tailnet (both offline on 2026-12-09; the phone is not on the tailnet), open https://caps.tail0144cb.ts.net:8445/ and confirm the approval page appears.
Then check AC1 and finish the task. README Security already lists tcp:8445.

2026-12-10: owner added tcp:8445 to the grant; the PC's packet filter now lists 4000, 8443 and 8445 from the owner's devices; the approval page at https://caps.tail0144cb.ts.net:8445/ opened from the Mac mini (owner confirmed, nothing held).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Follow-ups from TASK-046. The approval page for held Google actions now opens from the owner's other tailnet devices (tcp:8445 added to the one grant; README Security lists it; checked from the Mac mini). install.ps1 ran to the end with the four sandbox images present and reports a workspace-mcp version mismatch; sandbox.ps1 status shows the address for running and stopped sandboxes (the line match ran on joined output); TASK-046's notes record the stop check.
<!-- SECTION:FINAL_SUMMARY:END -->

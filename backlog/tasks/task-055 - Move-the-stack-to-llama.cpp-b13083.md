---
id: TASK-055
title: Move the stack to llama.cpp b13083
status: Done
assignee:
  - '@claude'
created_date: '2026-12-09 06:14'
updated_date: '2026-12-09 07:38'
labels: []
milestone: m-9
dependencies:
  - TASK-048
references:
  - scripts/versions.psd1
  - config/llama-swap.yaml
  - scripts/ai-up.ps1
priority: high
type: task
ordinal: 55000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-048 measured b13083 against the pinned b11719 with Qwen3.8 27B and the production flags: faster on every measure, 0.8 GB less VRAM, the same template, vision and client results. Qwen4 (m-9) needs it anyway. The owner chose to move everything to b13083 (2026-12-09).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 versions.psd1 pins b13083 (win-cuda-13.5-x64 and cudart) with the release's SHA-256 hashes, and install.ps1 -CheckOnly reports llama.cpp as installed
- [x] #2 config/llama-swap.yaml and scripts/ai-up.ps1 use llama.cpp-b13083, and no script or config outside the backlog and bench fixtures still names b11719
- [x] #3 The stack restarts on b13083: llama-swap serves local-coder and local-coder-vision through the router, and a request to each answers
- [x] #4 README names the new pin, and doc-004 records the choice and that it supersedes decision-002's llama.cpp pin (decision bodies cannot be edited through the CLI)
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. versions.psd1: b13083 archives and hashes from TASK-048, a Cuda field, MinCudaVersion 13.0. 2. llama-swap.yaml and ai-up.ps1 folder names; install.ps1 step label from the pin. 3. README pins and driver requirement; doc-004 records the choice. 4. install.ps1 -CheckOnly, ai-down/ai-up, one request per model through the router.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
install.ps1 -CheckOnly: [ok] llama.cpp b13083 (CUDA 13.5), everything in place. ai-down/ai-up: stack healthy in 16.3 s. Through the router (127.0.0.1:4000, router key): local-coder answered 391 in 15.8 s (load included), local-coder-vision 391 in 31.1 s; both served by D:\local-ai\bin\llama.cpp-b13083\llama-server.exe. Remaining b11719 mentions: the backlog history, bench/quality fixtures (frozen copies of PR 033) and a comment in versions.psd1. MinCudaVersion went from 12.8 to 13.0, since the build is CUDA 13.5 (driver 621.40 here). b11719 stays in D:\local-ai\bin for a rollback (revert the change, ai-down, ai-up).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The stack runs on llama.cpp b13083 instead of b11719 (the owner's choice after TASK-048). versions.psd1 pins b13083 win-cuda-13.5 with the release hashes, and the minimum driver CUDA version is now 13.0; llama-swap.yaml and ai-up.ps1 use the new folder; install.ps1 shows the CUDA version from the pin; README and doc-004 record it. Verified: install.ps1 -CheckOnly is all ok, the stack restarted healthy, and local-coder and local-coder-vision answered through the router from the b13083 server. Rollback: b11719 is still on disk; revert the commit and restart the stack.
<!-- SECTION:FINAL_SUMMARY:END -->

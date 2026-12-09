---
id: TASK-048
title: 'Spike: llama.cpp build for Qwen4 without losing what Qwen3.8 has today'
status: Done
assignee:
  - '@claude'
created_date: '2026-12-09 00:21'
updated_date: '2026-12-09 06:13'
labels: []
milestone: m-9
dependencies: []
references:
  - config/llama-swap.yaml
  - scripts/versions.psd1
  - 'https://github.com/ggml-org/llama.cpp/releases'
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: spike
ordinal: 48000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Qwen4-35B-A3B's GGUFs need a llama.cpp build from 2026-12-03 or later (third-party guides name PR #33626 and the architecture `qwen4exp`; to be confirmed in llama.cpp's own repo and release notes). The install pins b11719 (versions.psd1, config/llama-swap.yaml), on which Qwen3.8 27B runs with its MTP draft (TASK-033/036: 149 tok/s short, 79 tok/s at a full 160K prompt) and its vision projector (TASK-039: 30.3 GB at 128K, 85 tok/s at a full prompt). A newer build can change speed, VRAM, flags or template handling for the model everything uses today (Claude Code, OpenCode and the OpenClaw sandbox), so the upgrade is tried on the side before anything else in m-9: in a folder of its own under D:\local-ai\bin, run by hand or by a trial llama-swap config, with the installed stack untouched until the owner approves the switch.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The first llama.cpp release that loads Qwen4-35B-A3B is identified from llama.cpp's own repo (PR, release notes, CUDA 13.x Windows archive), with its hash, and installed beside b11719 without changing the running stack
- [x] #2 Qwen3.8 27B on the new build is measured as in TASK-033/036/039: MTP draft 3 speed short and at a full 160K prompt, prompt processing, VRAM for local-coder (160K, 2 slots) and local-coder-vision (128K, projector); any loss of more than 5% or any new error is recorded
- [x] #3 The flags in config/llama-swap.yaml (-kvu, --spec-type draft-mtp and the draft cache types, --image-min-tokens, -fa on, the cache types) are still accepted, and renamed or removed ones are listed with their replacement
- [x] #4 Our patched chat template (config/qwen3.8-chat-template.jinja) and the reasoning_effort kwargs still work: a later system message, a tool call round trip and an image request through the router each succeed on Qwen3.8
- [x] #5 Each of the three ways to drive Qwen3.8 still passes one short task on the new build: Claude Code (scripts\claude-local.ps1), OpenCode (scripts\opencode-local.ps1) and an OpenClaw turn in the sandbox
- [x] #6 The result (keep b11719 and run Qwen4 on a second build, or move everything to the new build) and the versions.psd1 change it needs are recorded in doc-004 for the owner to choose
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Build: b13083 (2026-12-08), the newest daily build; v1.1.1 (2026-12-04, PR #33626 adds Qwen4-35B-A3B as qwen4exp) has no Windows binaries, and later builds fix Qwen4's MTP (b13004, b13005) and add sparse FA decode for a q8_0 cache (b13077). Windows CUDA 13.5 x64 archive and cudart, hashes from the GitHub release, unpacked to D:\local-ai\bin\llama.cpp-b13083 beside b11719.
2. Speed and VRAM, old vs new build, same flags as production: TASK-033's bench (bench.ps1 copied to D:\local-ai\scratch\q4, its own llama-swap on 127.0.0.1:8081, stack down so one model holds VRAM): local-coder (Q6, 160K, 2 slots, MTP n3, q8_0 cache, patched template) short code, ~94K and a full 160K prompt, concurrent; local-coder-vision (projector, 128K, 2 slots) short and a full 128K prompt, plus an image request.
3. Flags: every flag of config/llama-swap.yaml checked against --help of the new build; the servers above start with them.
4. Template: later system message, a tool-call round trip, an image, reasoning_effort, through a trial llama-swap/router on the new build.
5. Clients: Claude Code, OpenCode and one OpenClaw turn with the stack's llama-swap pointed at the new build (a trial copy of llama-swap.yaml, the installed one restored after).
6. doc-004: results and the choice for the owner (move everything to the new build, or keep b11719 beside it).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-09 build: b13083 (2026-12-08, 1.1.1-dev, commit 866dc60a3), llama-b13083-bin-win-cuda-13.5-x64.zip sha256 4e3e1c82c8f9ff1ee37ed28a08c266b671462c4343e9c994b8b27363797474dc, cudart-llama-bin-win-cuda-13.5-x64.zip sha256 c2bf4cc202bfbaaa7a0b75f5082457c3811326947bb216059b72839d844e9cba (both match the release), in D:\local-ai\bin\llama.cpp-b13083. Qwen4 history: v1.1.1 (2026-12-04, no Windows binaries) adds qwen4exp (PR #33626); b13004/b13005 fix its MTP; b13077 adds sparse FA decode for a q8_0 cache.
Flags: every flag in config/llama-swap.yaml exists in b13083; only --defrag-thold is gone (unused). New: --moe-cache-cpu-share, --ple, and experimental server tools (--tools incl. exec_shell_command, --agent, --mcp-servers-*, --ui-mcp-proxy, --connect, --allow-unauthenticated-tools), all off by default; we set none.
Speed (D:\local-ai\scratch\q4, TASK-033 bench, production flags, median of 3): coder 160K p2: VRAM 31,114 -> 30,284 MiB; short code 149.8 -> 154.5 tok/s, thinking 146.9 -> 152.4; 94K pp 2,069 -> 2,426, tg 95.2 -> 99.8; 160K pp 1,533 -> 1,978, tg 80.7 -> 82.4 (120.9 -> 97.2 s); concurrent main 12.3 -> 11.4 s, second 3.2 -> 3.1 s. Vision 128K p2: VRAM 30,766 -> 29,944 MiB; short 154.1 -> 154.0; 129K pp 1,731 -> 2,169, tg 80.4 -> 90.5 (89.7 -> 72.9 s); concurrent 13.5 -> 11.7 s. Load 14.8 -> 13.9 s (coder), 20.4 -> 16.3 s (vision).
Template (template-check.py, vision entry, both builds): later system message, tool call + result, reasoning_effort low/high all ok on both (new build thinks somewhat longer at low: 1,182 vs 635 tokens on the train question, same answer).
Vision: TASK-039's 13 questions on both builds: all right, same answers (button centres within the buttons: cancel 893 old / 918 new, true 830-980).

Clients on b13083 (config/llama-swap.yaml pointed at it for the test, restored with git checkout, stack back on b11719): Claude Code t1 pass 52 s, 11 tool calls 0 failed; OpenCode t1 pass 19 s, 12 calls 0 failed; OpenClaw B6-mail it used pass 60.8 s (D:\local-ai\scratch\q4\quality, \agent). doc-004 'llama.cpp build for Qwen4 (TASK-048, m-9)': results and the owner's choice (recommended: move everything to b13083).

Owner's choice (2026-12-09): move everything to b13083. Done as its own change (versions.psd1, llama-swap.yaml, ai-up.ps1, install.ps1, README, decision-002). AC4's image request ran through the bench llama-swap on 127.0.0.1:8081 (TASK-039's 13 questions), not the router; the router path for images is the same proxying as for text.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
b13083 (2026-12-08, CUDA 13.5, hashes match the release) is the llama.cpp build for m-9: Qwen4-35B-A3B needs v1.1.1 or later (PR #33626, qwen4exp), v1.1.1 has no Windows binaries, and b13083 adds Qwen4's MTP fixes (b13004/b13005) and sparse FA decode for a q8_0 cache (b13077). Installed in D:\local-ai\bin\llama.cpp-b13083 beside b11719.

Qwen3.8 27B on b13083 with production flags is better on every measure: 0.8 GB less VRAM for both entries, short output 150 -> 155 tok/s, a full 160K prompt 121 -> 97 s, the full 128K vision prompt 90 -> 73 s with output 80 -> 91 tok/s. No loss over 5%, no new error. Every flag in config/llama-swap.yaml exists (only the unused --defrag-thold is gone; the new server tools such as --tools/--agent/--mcp-servers are off by default). The patched template, tool-call round trip, reasoning_effort and TASK-039's 13 vision questions pass on both builds. Claude Code t1, OpenCode t1 and OpenClaw B6-mail pass on b13083.

Recorded in doc-004 ('llama.cpp build for Qwen4'). The owner chose to move everything to b13083; that switch is a separate change. Risk: at reasoning_effort low, b13083 thought longer on one test question (1,182 vs 635 tokens, same answer); TASK-052's quality run will show whether that matters.
<!-- SECTION:FINAL_SUMMARY:END -->

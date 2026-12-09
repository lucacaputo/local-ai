---
id: TASK-048
title: 'Spike: llama.cpp build for Qwen4 without losing what Qwen3.8 has today'
status: To Do
assignee: []
created_date: '2026-12-09 00:21'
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
- [ ] #1 The first llama.cpp release that loads Qwen4-35B-A3B is identified from llama.cpp's own repo (PR, release notes, CUDA 13.x Windows archive), with its hash, and installed beside b11719 without changing the running stack
- [ ] #2 Qwen3.8 27B on the new build is measured as in TASK-033/036/039: MTP draft 3 speed short and at a full 160K prompt, prompt processing, VRAM for local-coder (160K, 2 slots) and local-coder-vision (128K, projector); any loss of more than 5% or any new error is recorded
- [ ] #3 The flags in config/llama-swap.yaml (-kvu, --spec-type draft-mtp and the draft cache types, --image-min-tokens, -fa on, the cache types) are still accepted, and renamed or removed ones are listed with their replacement
- [ ] #4 Our patched chat template (config/qwen3.8-chat-template.jinja) and the reasoning_effort kwargs still work: a later system message, a tool call round trip and an image request through the router each succeed on Qwen3.8
- [ ] #5 Each of the three ways to drive Qwen3.8 still passes one short task on the new build: Claude Code (scripts\claude-local.ps1), OpenCode (scripts\opencode-local.ps1) and an OpenClaw turn in the sandbox
- [ ] #6 The result (keep b11719 and run Qwen4 on a second build, or move everything to the new build) and the versions.psd1 change it needs are recorded in doc-004 for the owner to choose
<!-- AC:END -->

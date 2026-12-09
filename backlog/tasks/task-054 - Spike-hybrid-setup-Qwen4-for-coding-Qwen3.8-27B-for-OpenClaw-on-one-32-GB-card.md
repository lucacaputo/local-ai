---
id: TASK-054
title: >-
  Spike: hybrid setup: Qwen4 for coding, Qwen3.8 27B for OpenClaw, on one 32 GB
  card
status: To Do
assignee: []
created_date: '2026-12-09 00:21'
labels: []
milestone: m-9
dependencies:
  - TASK-052
  - TASK-053
references:
  - config/llama-swap.yaml
  - config/litellm.yaml
  - scripts/ai-up.ps1
  - scripts/control-service.py
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: spike
ordinal: 54000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The owner's preferred outcome if Qwen4 codes well but is not better for agents: Qwen4 serves Claude Code and OpenCode, Qwen3.8 27B with vision serves the OpenClaw sandboxes. Today llama-swap runs one model at a time and Qwen3.8 with vision alone takes 30.3 GB of the 32 GB card (TASK-039), so both cannot sit on the GPU as they are, and a coding session and an agent turn often overlap (the agent runs on its own; scheduled tasks come in m-7). The stack's scripts assume one model: ai-up checks port 10001 and warns below 30200 MiB free, the control service maps only port 10001 (scripts/control-service.py), the game guard refuses below 22000 MiB, and the router has local-coder, local-light (an alias) and local-coder-vision. Every scenario is measured with both workloads running at once, not just each alone.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Scenario A, swap on demand (llama-swap as today, one model at a time): the switch time each way, what a waiting request sees, and the total delay when a coding session and an agent turn alternate for 30 minutes (a scripted mix of OpenCode and bake-off requests)
- [ ] #2 Scenario B, both resident on the GPU (llama-swap groups or two servers with swap off): the smallest entries of each that fit together with about 1.5 GB free (for example Qwen4 Q4 at a reduced window with Qwen3.8 at a smaller quant or window), with speed and the quality impact of the smaller entries checked on a few quality and bake-off tasks
- [ ] #3 Scenario C, Qwen4 with its experts in system RAM (--n-cpu-moe) next to Qwen3.8 with vision on the GPU: speed of each with both under load, RAM headroom on the 31 GB PC with the Docker sandbox running, and whether a RAM upgrade would be the real fix (what size, and the speed it would allow)
- [ ] #4 Scenario D, one model for both (Qwen4 with vision), taken from the OpenClaw spike's result, for comparison on the same mixed workload
- [ ] #5 For the chosen scenario: the changes needed in llama-swap.yaml (entries, groups, ttl), litellm.yaml (names: local-coder for Qwen4, local-coder-vision staying on Qwen3.8, local-light), ai-up and ai-down (ports, VRAM checks and thresholds), the control service's model ports, the game guard, idle unload, versions.psd1 and install.ps1, listed file by file
- [ ] #6 A decision record (proposed) in the backlog and its full text in doc-004: replace, hybrid (which scenario) or keep Qwen3.8, with the numbers from this milestone, for the owner to accept before any integration task is created
<!-- AC:END -->

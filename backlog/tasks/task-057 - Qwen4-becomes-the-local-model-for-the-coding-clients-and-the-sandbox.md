---
id: TASK-057
title: Qwen4 becomes the local model for the coding clients and the sandbox
status: Done
assignee:
  - '@claude'
created_date: '2026-12-10 08:59'
updated_date: '2026-12-10 09:04'
labels: []
milestone: m-9
dependencies:
  - TASK-051
  - TASK-056
priority: high
type: task
ordinal: 57000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Owner's decision (2026-12-10) after TASK-051 to TASK-056: Qwen4-35B-A3B UD-Q4_K_M (320K shared by 2 slots, q4_0 cache, MTP draft 4, vision projector; the local-qwen4 trial entry) replaces Qwen3.8 27B as local-coder (and its alias local-light) for OpenCode and Claude Code, and the OpenClaw sandbox uses the same model, so one model stays loaded and switching between coding and the sandbox does not reload it. Apply the config diffs recorded in TASK-051's notes; the trial entries go away. Qwen3.8 files stay on disk but are no longer referenced.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 config/llama-swap.yaml serves Qwen4 as local-coder (alias local-light, the sandbox's model name served by the same process), with the local-qwen4 flags; the trial entries local-qwen4, local-qwen4-q5 and the Qwen3.8 local-coder-vision entry are gone, and LiteLLM matches
- [x] #2 config/opencode.json and config/claude-settings.json use a 327680 window, image input in OpenCode and reasoningEffort high (Qwen4 has no medium)
- [x] #3 The sandbox's OpenClaw config names the Qwen4 model and window; the owner's sandbox is rebuilt and answers a prompt
- [x] #4 install.ps1 (versions.psd1) downloads and checks the Qwen4 files; ai-up checks for them; ai-up/ai-down/control service know the model's port
- [x] #5 After ai-down and ai-up, OpenCode and Claude Code (installed configs) each finish t1 on local-coder, and README/doc-004 describe Qwen4 as the model
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. llama-swap: local-coder becomes the local-qwen4 entry on port 10001; remove the trial entries and local-coder-vision; LiteLLM to match. 2. opencode.json, claude-settings.json: the TASK-051 diffs. 3. openclaw.json5 and test-sandbox.ps1: local-coder, 327680. 4. versions.psd1: the Qwen4 files with hashes; ai-up's model check. 5. ai-down/ai-up, install -CheckOnly, t1 in both clients, sandbox rebuild and test-sandbox, one agent task. 6. README, doc-004.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-10: done as planned. Sandbox uses local-coder directly (no alias kept for local-coder-vision; the sandbox key allows any local-* model). ModelMinFreeVramMiB stays 30200 (Qwen4 entry 29.1 GB). config/qwen3.8-chat-template.jinja is no longer referenced but kept. Checks: install -CheckOnly all ok incl. three Qwen4 files; ai-down/ai-up healthy; t1 Claude Code pass 30 s, OpenCode pass 12 s (5/5 hidden each, 0 tool errors, ~275 tok/s), runs local-coder-t1-t057-r1 / oc-local-coder-t1-t057-r1 in D:\local-ai\scratch\quality\runs; sandbox rebuilt (image 58a056cdeb30), test-sandbox all ok; B6-web en used PASS 18.5 s (D:\local-ai\scratch\agent-bench\t057); llama-swap /running shows only local-coder (Qwen4) serving all of it.

Cleanup (owner, 2026-12-10): deleted D:\local-ai\models\Qwen3.8-27B-UD-Q6_K.gguf and Qwen3.8-27B-mmproj-F16.gguf, the Qwen4 UD-Q5_K_M and UD-Q6_K files (about 116 GB freed in all; D: 163 GB free); removed config/qwen3.8-chat-template.jinja (bench fixtures keep their own copies); removed the sandbox image tags pre-053 and build-056.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Qwen4-35B-A3B UD-Q4_K_M (320K shared by 2 slots, q4_0 cache, MTP draft 4, vision; 29.1 GB) is now local-coder/local-light for OpenCode and Claude Code and the OpenClaw sandbox's model, so one model stays loaded for both. Trial entries and Qwen3.8's vision entry removed; opencode.json and claude-settings.json at 327680 with image input and effort high; versions.psd1 pins the three Qwen4 files for install.ps1; README and doc-004 updated. Verified after ai-down/ai-up with the installed configs: install -CheckOnly ok, t1 passes in both clients, test-sandbox all ok, B6-web passes, one llama-server serving all. Qwen3.8 files, other Qwen4 quants and the Qwen3.8 chat template removed. The Mac needs a git pull to get the new opencode.json.
<!-- SECTION:FINAL_SUMMARY:END -->

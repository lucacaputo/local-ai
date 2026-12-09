---
id: TASK-051
title: 'Spike: Qwen4 as the coding model in OpenCode and Claude Code'
status: To Do
assignee: []
created_date: '2026-12-09 00:21'
labels: []
milestone: m-9
dependencies:
  - TASK-050
references:
  - config/opencode.json
  - config/claude-settings.json
  - scripts/opencode-local.ps1
  - scripts/claude-local.ps1
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: spike
ordinal: 51000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The coding stack has two clients on the router: Claude Code (scripts\claude-local.ps1, config/claude-settings.json, a 163840-token window) and OpenCode (scripts\opencode-local.ps1, config/opencode.json, chosen in TASK-035, set up on the PC and the Mac in TASK-038, with its permission list and reasoningEffort medium). Both must work with Qwen4 before any quality run means anything: tool-call format, thinking, the output cap (32000), long outputs, compaction at the new window, and image input if OpenCode sends it. Runs use a trial model name on the router and llama-swap (for example local-coder-q4), so local-coder and the clients' defaults stay as they are; the Mac uses the router over the tailnet as today.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A trial Qwen4 entry is served by llama-swap and the router under its own name with the window and cache chosen in the previous spikes, and both clients list it (a trial OpenCode config and claude-settings passed with -ClientConfig, not the installed ones)
- [ ] #2 OpenCode on the PC: a session reads files, edits, runs the allowed commands, asks before the others (the permission list in config/opencode.json still applies), uses thinking at reasoningEffort medium, and finishes a multi-file edit with tests; any tool-call or template error is recorded with its fix
- [ ] #3 OpenCode on the Mac (TASK-038 setup) runs the same session against the PC over the tailnet
- [ ] #4 Claude Code through the router does the same session; the context and output limits (CLAUDE_CODE_MAX_CONTEXT_TOKENS, the file read cap) are set to the window chosen in the long-context spike, and autocompaction is triggered once on purpose and the session continues correctly after it
- [ ] #5 The reasoning effort levels (low, medium, high) are compared on two quality tasks (t1, t5) for time and pass, since Qwen4's default thinking may differ from Qwen3.8's
- [ ] #6 An image (a screenshot) sent from OpenCode is read correctly if OpenCode supports image input with this provider; otherwise that is recorded
- [ ] #7 The client config changes needed (opencode.json limits and options, claude-settings.json, chat template or kwargs) are written down as diffs in the task notes, not applied to the installed configs
<!-- AC:END -->

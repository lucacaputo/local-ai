---
id: TASK-050
title: 'Spike: long-context accuracy of Qwen4 by window and cache quantization'
status: To Do
assignee: []
created_date: '2026-12-09 00:21'
labels: []
milestone: m-9
dependencies:
  - TASK-049
references:
  - config/claude-settings.json
  - config/opencode.json
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: spike
ordinal: 50000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A window that fits is not a window that works: the model must still find and use what is far back in it, and a quantized cache can hurt that. Qwen4 claims about 1M tokens natively and its linear-attention layers compress the past, which may recall exact text worse than full attention. Coding sessions in Claude Code and OpenCode fill the window with file reads and tool output, and their compaction triggers at a share of it (claude-settings.json: CLAUDE_AUTOCOMPACT_PCT_OVERRIDE 80), so the usable window decides the context limit we give the clients. Runs use the entries chosen in the fit spike, and the same tests on Qwen3.8 27B at its 160K give the baseline.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A retrieval test of our own (a fact or line placed at 10%, 50% and 90% depth in filler made of real code from this repo, several facts at once, and a question that needs two facts together) runs at 32K, 128K, 256K, 512K and the largest fitting window, scored automatically, and is kept under bench/ with its runner
- [ ] #2 The test runs for each cache type that fit (f16, q8_0, q4_0, K q8_0 / V q4_0) on the chosen quants, and for Qwen3.8 27B at 160K with q8_0 as the baseline; accuracy by depth and window is in one table
- [ ] #3 A coding long-context check: the whole of a real folder of this repo (scripts\, sandbox\ and config\, or more to reach the window) in the prompt, then 5 questions whose answers sit in single lines across those files (which function sets X, which port, which flag), scored by hand with a written key
- [ ] #4 Prompt-cache reuse across turns is checked at a large window (a second turn with the same prefix does not reprocess it), since the linear layers may handle cache reuse differently from Qwen3.8
- [ ] #5 The recommended window and cache type per entry, and the context limit to give Claude Code and OpenCode (with the compaction setting), are recorded in doc-004 with the numbers behind them
<!-- AC:END -->

---
id: TASK-052
title: 'Quality check: Qwen4 vs Qwen3.8 on the coding set and the R4 gate'
status: To Do
assignee: []
created_date: '2026-12-09 00:21'
labels: []
milestone: m-9
dependencies:
  - TASK-051
references:
  - bench/quality/README.md
  - bench/quality/run-all.ps1
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: spike
ordinal: 52000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The decision needs Qwen4's quality on our own tasks, not the launch benchmarks: a mixture of experts with about 3B active parameters can lose to a dense 27B model on long multi-step tool use even when it is several times faster. The set is bench/quality (TASK-034): t1 and t2 (edits with hidden tests), t3 (review with seeded bugs), t4 (PR description), t5 (long thinking), t6 and t6c (long output, many tools vs few), run in Claude Code and in OpenCode (run-all.ps1 -Client opencode). The R4 gate of the coding stack is failed tool calls under 5%. Qwen3.8 27B's numbers on the same build are the baseline.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every task t1-t6c runs at least 2 times in OpenCode and 2 times in Claude Code on the chosen Qwen4 coding entry, and on Qwen3.8 local-coder on the same llama.cpp build, with time, pass, tool calls and failed tool calls per run
- [ ] #2 If the fit spike left two Qwen4 entries worth it (for example Q4 at a huge window and Q6 at a smaller one), both run the set
- [ ] #3 Failed tool calls stay under 5% (R4) for the entry to pass; failures are read in the transcripts and sorted into model errors, template or client problems (fixed and rerun) and bench artifacts
- [ ] #4 A long-context coding task is added to bench/quality (a change that needs reading most of a real folder of this repo before editing, with a hidden test or a rubric) and runs on both models at their own windows
- [ ] #5 Results are in one table in doc-004: pass rate, median and worst time per task, failed tool calls, by model and client, with a short reading of where each model is better
<!-- AC:END -->

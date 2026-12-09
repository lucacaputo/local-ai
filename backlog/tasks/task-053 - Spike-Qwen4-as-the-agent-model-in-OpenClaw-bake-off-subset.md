---
id: TASK-053
title: 'Spike: Qwen4 as the agent model in OpenClaw (bake-off subset)'
status: To Do
assignee: []
created_date: '2026-12-09 00:21'
labels: []
milestone: m-9
dependencies:
  - TASK-050
references:
  - bench/agent/README.md
  - config/openclaw.json5
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: spike
ordinal: 53000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The hybrid question has two sides: Qwen4 for coding, and whether it could also replace Qwen3.8 27B with vision in the OpenClaw sandboxes (one model for everything, no switching). The agent bake-off (TASK-045) is the yardstick: Qwen3.8 passed 23/24 with failed tool calls at 4.4% (without the bench-only web_fetch refusals), slowest run 505 s; B2 had two one-off model slips. Qwen4's speed could cut the long B1 and B4 runs, and its window could help long agent sessions, but it must read screenshots (the vision projector) and keep the tool-use discipline. Runs use a trial model in the sandbox config (config/openclaw.json5 names local/local-coder-vision; a trial copy points at the Qwen4 entry), with the bench's own sandbox and test account (bench/agent README).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A trial Qwen4 entry with the vision projector is served under its own router name, and the sandbox runs a trial OpenClaw config naming it, with the window and timeouts adjusted to the entry (contextWindow, maxTokens, timeoutSeconds)
- [ ] #2 The TASK-045 subset runs in a fresh and a used sandbox, Italian and English: B1, B2, B4, B6-web and B6-mail (20 runs), with the same checks and the same counting of failed tool calls
- [ ] #3 Pass rate, time per run and failed tool calls are compared with TASK-045's final round in one table; every failure is read in the session transcript and classed as model, config or bench
- [ ] #4 The vision checks of TASK-039 (screenshot and scanned page, both languages) and a browser task that needs reading the page image pass on the Qwen4 entry
- [ ] #5 The result says whether Qwen4 can be the agent model too, or whether OpenClaw stays on Qwen3.8 27B with vision
<!-- AC:END -->

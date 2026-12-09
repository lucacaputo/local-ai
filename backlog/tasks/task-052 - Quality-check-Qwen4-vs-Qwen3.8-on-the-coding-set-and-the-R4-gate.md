---
id: TASK-052
title: 'Quality check: Qwen4 vs Qwen3.8 on the coding set and the R4 gate'
status: Done
assignee:
  - '@claude'
created_date: '2026-12-09 00:21'
updated_date: '2026-12-09 20:49'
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
- [x] #1 Every task t1-t6c runs at least 2 times in OpenCode and 2 times in Claude Code on the chosen Qwen4 coding entry, and on Qwen3.8 local-coder on the same llama.cpp build, with time, pass, tool calls and failed tool calls per run
- [x] #2 If the fit spike left two Qwen4 entries worth it (for example Q4 at a huge window and Q6 at a smaller one), both run the set
- [x] #3 Failed tool calls stay under 5% (R4) for the entry to pass; failures are read in the transcripts and sorted into model errors, template or client problems (fixed and rerun) and bench artifacts
- [x] #4 A long-context coding task is added to bench/quality (a change that needs reading most of a real folder of this repo before editing, with a hidden test or a rubric) and runs on both models at their own windows
- [x] #5 Results are in one table in doc-004: pass rate, median and worst time per task, failed tool calls, by model and client, with a short reading of where each model is better
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Long-context task t7 in bench/quality: fixture sandbox-lc (a copy of sandbox/ gate, guard and google/relay, about 82 KB), four linked changes across the three modules after reading every file, hidden tests graders/t7.hidden.test.ts (checked: 0/4 on the fixture, 4/4 on a reference solution); one existing relay test conflicts with change 2 on purpose, so the model has to update it.
2. Second Qwen4 entry (AC2): local-qwen4-q5, Q5_K_M with the same flags at 160K, no projector, to isolate weight precision. Trial client configs in spike/task-052.
3. The set t1-t7 (t6c in Claude Code only) x2 in Claude Code and OpenCode on local-coder (Qwen3.8, installed configs), local-qwen4 (spike/task-051 trial configs) and local-qwen4-q5, all on b13083, into D:\local-ai\scratch\quality\t052.
4. Read the failed tool calls in the transcripts and sort them (model, template or client, bench artifact); fix and rerun where a client or template problem shows.
5. Table in doc-004: pass rate, median and worst time per task, failed tool calls, by model and client.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Run 2026-12-09 (t052.ps1): t1-t7 x2 in Claude Code and OpenCode (t6c CC only) on local-qwen4 (spike/task-051 configs), local-qwen4-q5 (spike/task-052) and local-coder (installed configs), 90 runs, data in D:\local-ai\scratch\quality\t052. t3 and t4 graded by hand against the README rubrics.

Results (full table and reading in doc-004, section TASK-052):
- Pass: Q4 15/16 CC, 12/14 OC; Q5 15/16, 11/14; Qwen3.8 15/16, 13/14. Without t3: Q4 25/26, Q5 25/26, Qwen3.8 26/26.
- Total time: Q4 1,019 s CC / 983 s OC; Q5 868 / 1,086; Qwen3.8 2,390 / 1,734.
- t3: 7 of 12 reviews cut off by quoting the chat template's control tokens (bench artifact, every model, as in TASK-035); all 5 complete reviews found 3/3 seeded bugs, no file edits.
- t4: 12/12 pass, no invented facts.
- Failures outside t3: Q4 CC t7 r1 (planned all edits in ~14.6K tokens of thinking, ended the turn twice with no output or tool call) and Q5 OC t6 r1 (wrote the module inside the thinking, hit the 32K output cap). Same pattern: work done in thinking, no action.
- Failed tool calls read in every transcript: 34 of 40 in CC are red test runs (PowerShell reports non-zero exit as an error), 5 environment probes (Qwen4: python not installed, Test-Path False, an enum check script), 4 Qwen3.8 model errors (WebFetch without permission, 2 OpenCode Edit oldString misses, 1 path broken by the t3 quoting). No malformed calls, broken JSON or Edit misses for Qwen4. Excluding red test runs (as TASK-034 did): Q4 1.6% CC / 0% OC, Q5 0.8% / 0%, Qwen3.8 0.4% / 1.4%: all pass R4. Raw: Q4 4.1% passes, Q5 7.4% and Qwen3.8 5.7% over in CC.
- No template or client problem found that needed a fix and rerun.
- Q5_K_M gives no quality gain over Q4_K_M; Q4 at 320K with vision stays the choice.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Ran bench/quality on Qwen4 Q4 (local-qwen4, 320K, the chosen entry), Qwen4 Q5_K_M (local-qwen4-q5, 160K trial) and Qwen3.8 (local-coder), in Claude Code and OpenCode, 2 runs per task, 90 runs on b13083. Added t7, a long-context task: read the sandbox's gate, guard and Google relay (fixture sandbox-lc, ~82 KB), make four linked changes, graded by hidden tests. Quality is level (25/26, 25/26, 26/26 outside t3); Qwen4 is about twice as fast on the whole set. t3 is a bench artifact for every model (quoting the fixture's chat template control tokens ends the answer; all complete reviews found 3/3 bugs). Qwen4's own failure mode: doing the work inside its thinking with no tool call (once per Qwen4 entry). R4 passes for all three (0-1.6%, red test runs not counted, as in TASK-034). Q5 brings no gain; Q4 at 320K with vision stays. Table and reading in doc-004. Follow-up: t3's fixture could escape or drop the control tokens so the review task measures reviewing again.
<!-- SECTION:FINAL_SUMMARY:END -->

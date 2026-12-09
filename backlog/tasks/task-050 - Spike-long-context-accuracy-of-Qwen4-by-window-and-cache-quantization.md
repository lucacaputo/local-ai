---
id: TASK-050
title: 'Spike: long-context accuracy of Qwen4 by window and cache quantization'
status: Done
assignee:
  - '@claude'
created_date: '2026-12-09 00:21'
updated_date: '2026-12-09 14:00'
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
- [x] #1 A retrieval test of our own (a fact or line placed at 10%, 50% and 90% depth in filler made of real code from this repo, several facts at once, and a question that needs two facts together) runs at 32K, 128K, 256K, 512K and the largest fitting window, scored automatically, and is kept under bench/ with its runner
- [x] #2 The test runs for each cache type that fit (f16, q8_0, q4_0, K q8_0 / V q4_0) on the chosen quants, and for Qwen3.8 27B at 160K with q8_0 as the baseline; accuracy by depth and window is in one table
- [x] #3 A coding long-context check: the whole of a real folder of this repo (scripts\, sandbox\ and config\, or more to reach the window) in the prompt, then 5 questions whose answers sit in single lines across those files (which function sets X, which port, which flag), scored by hand with a written key
- [x] #4 Prompt-cache reuse across turns is checked at a large window (a second turn with the same prefix does not reprocess it), since the linear layers may handle cache reuse differently from Qwen3.8
- [x] #5 The recommended window and cache type per entry, and the context limit to give Claude Code and OpenCode (with the compaction setting), are recorded in doc-004 with the numbers behind them
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. bench/longctx/run.py: filler of real code (this repo, then LiteLLM's source for large windows), facts at 10/50/90% plus a two-hop question; a second request on the same prefix checks prompt-cache reuse. --hard mode: 24 keys, 4 overridden later, 8 asked. Scoring per JSON field (rescore.py).
2. Entries loaded once at their largest window (fit spike): Q4_K_M f16 256K, q8_0 384K, K q8 V q4 512K, q4_0 768K; Q5_K_M q8_0 192K; Q6_K q8_0 96K; Qwen3.8 160K q8_0 (production flags) as the baseline. Windows 32K/128K/256K/512K/largest, two repeats.
3. bench/longctx/code-check.py: scripts/sandbox/config/bench in one prompt, five single-line questions, key in code-check-key.md, two repeats on four entries.
4. doc-004: table, recommendation, client limits.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Easy mode (lc.jsonl): every entry 8/8 (4 questions x 2 repeats) at every window: Qwen3.8 32K/128K/155K; Q4_K_M f16 to 250K, q8_0 to 378K, K q8 V q4 to 517K, q4_0 to 768K; Q5_K_M q8_0 to 187K; Q6_K q8_0 to 90K. Request B on the same prefix processed 476-479 tokens every time (prompt cache reused up to 768K).
Hard mode (lc-hard.jsonl, rescored per JSON field): 18/18 everywhere except Qwen3.8 128K 17/18 ('not found' for one key) and Q4_K_M q8_0 384K 16/18 (one key swapped to the wrong project and one invented). The first scorer matched the key anywhere in the answer and had counted the swap as right; run.py now scores per field and rescore.py rescored all files.
Coding check (cc.jsonl): 5/5 in both repeats for Qwen3.8 (56 s), Q4_K_M MTP 4 q8_0 192K (22 s), Q4_K_M q4_0 768K (21 s), Q5_K_M MTP 4 K q8 V q4 128K (22 s); 111,244 tokens.
Qwen4 thought for 300-800 characters on the retrieval questions vs 2,000-13,500 for Qwen3.8.
Recommendation (doc-004 'Qwen4 long-context accuracy'): coding entry Q4_K_M MTP 4 q8_0 192K 2 slots; client limits 196608 with compaction at 80%; 320K q4_0 as the larger option; 768K single slot only for one-off questions; avoid the mixed K/V cache (slow decode). Stack back up on Qwen3.8 after the runs.

Owner's choice (2026-12-09): the 320K q4_0 entry with the vision projector and --spec-draft-n-ubatch 128 (TASK-049 follow-up), not the 192K q8_0 one. Client limits 327680 with compaction at 80%. doc-004's recommendation is updated.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Measured Qwen4's long-context recall by window and cache type with a synthetic retrieval test (easy: 4 notes; hard: 24 notes with 4 updated, 8 asked) and a coding check over 111K tokens of this repo.

- Easy test 8/8 everywhere up to Q4_K_M q4_0 at 768K. Hard test 18/18 everywhere except Q4_K_M q8_0 at 384K (16/18) and Qwen3.8 at 128K (17/18).
- Coding check 5/5 for every entry; Qwen4 about 22 s against 56 s for Qwen3.8.
- Prompt cache: a second question on the same prefix processes about 480 new tokens at every window up to 768K.
- The q4_0 cache loses no accuracy; the mixed K q8 / V q4 cache is the slowest at long context.
- Owner chose Q4_K_M, MTP 4, q4_0, 320K, 2 slots, with the projector; client limits 327680, compaction 80% (TASK-051 applies them).
- Scripts in bench/longctx (run.py, rescore.py, code-check.py and its key). Follow-up: edits to the middle of a long context are TASK-051's concern.
<!-- SECTION:FINAL_SUMMARY:END -->

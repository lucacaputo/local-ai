---
id: TASK-051
title: 'Spike: Qwen4 as the coding model in OpenCode and Claude Code'
status: Done
assignee:
  - '@claude'
created_date: '2026-12-09 00:21'
updated_date: '2026-12-10 08:50'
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
- [x] #1 A trial Qwen4 entry is served by llama-swap and the router under its own name with the window and cache chosen in the previous spikes, and both clients list it (a trial OpenCode config and claude-settings passed with -ClientConfig, not the installed ones)
- [x] #2 OpenCode on the PC: a session reads files, edits, runs the allowed commands, asks before the others (the permission list in config/opencode.json still applies), uses thinking at reasoningEffort medium, and finishes a multi-file edit with tests; any tool-call or template error is recorded with its fix
- [x] #3 OpenCode on the Mac (TASK-038 setup) runs the same session against the PC over the tailnet
- [x] #4 Claude Code through the router does the same session; the context and output limits (CLAUDE_CODE_MAX_CONTEXT_TOKENS, the file read cap) are set to the window chosen in the long-context spike, and autocompaction is triggered once on purpose and the session continues correctly after it
- [x] #5 The reasoning effort levels (low, medium, high) are compared on two quality tasks (t1, t5) for time and pass, since Qwen4's default thinking may differ from Qwen3.8's
- [x] #6 An image (a screenshot) sent from OpenCode is read correctly if OpenCode supports image input with this provider; otherwise that is recorded
- [x] #7 The client config changes needed (opencode.json limits and options, claude-settings.json, chat template or kwargs) are written down as diffs in the task notes, not applied to the installed configs
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Trial entry local-qwen4 in config/llama-swap.yaml and config/litellm.yaml: the chosen TASK-049/050 entry (Q4_K_M, MTP 4, q4_0, 320K, 2 slots, projector, draft ubatch 128), port 10003. local-coder stays as it is.
2. Trial client configs in spike/task-051: opencode.trial.json (local-qwen4, context 327680, output 32000, image input, reasoningEffort high since Qwen4 has no medium) and claude-settings.trial.json (CLAUDE_CODE_MAX_CONTEXT_TOKENS 327680, compaction 80%). Check that both clients list the model.
3. Reasoning effort through the router: which levels reach the template, what medium does.
4. OpenCode on the PC: quality tasks t1 and t2 (multi-file edit with tests) with the trial config; a permission check without --auto (an allowed and a not-allowed command).
5. Claude Code: t1 and t2 with the trial settings; a forced compaction (t6 with a small window via -ClientConfig) and the session continuing after it.
6. Effort comparison on t1 and t5 via OpenCode: low, high, xhigh (medium is rejected).
7. Image from OpenCode (opencode run -f screenshot).
8. Mac (AC3): needs the owner at the Mac; prepared, not run.
9. Notes: config diffs for opencode.json, claude-settings.json and llama-swap, not applied to the installed configs.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Trial entry local-qwen4 (config/llama-swap.yaml, config/litellm.yaml): Q4_K_M, MTP 4, q4_0, 320K, 2 slots, projector, --spec-draft-n-ubatch 128, sampling temp 1.0 / top_p 0.95 / top_k 20, -lm none; port 10003. Router /v1/models lists it; opencode models (trial config) lists local-ai/local-qwen4; Claude Code with the trial settings sees effectiveWindow 307680. Trial configs in spike/task-051. Runs: D:\local-ai\scratch\quality\runs (results.jsonl, tag t051*), scripts in D:\local-ai\scratch\q4 (t051a/b.ps1, perm.ps1, ocimg.ps1, compact.ps1, effort.ps1).

Reasoning effort: the template accepts xhigh, high, low, off and defaults to high when none is named (so Claude Code gets high through the router). A top-level reasoning_effort from OpenCode reaches the template through LiteLLM. 'medium', today's opencode.json value, is rejected with a 400 ('not supported by the chat template'), so the trial config uses high.

OpenCode on the PC (trial config, run --auto): t1 pass in 16 s (12 tool calls, 0 errors), t2 pass in 61 s (18 calls, 0 errors, 18 own tests, rename complete). Permissions without --auto: git status and npm test ran without asking (git is not on that PowerShell's PATH, unrelated), node -e was asked and rejected by opencode run.

Claude Code (trial settings): t1 pass in 30 s, t2 pass in 23 s (1 tool error: a failing test run the model then fixed).

Compaction:
- OpenCode t6 at 82K: 1 compaction, pass (307 s, 57 tests, 408 lines).
- Claude Code compacts at about 80% of the window minus 20K (31.7K at 64K, 64.6K at 100K); for a model it does not know it routes through 'reactive' compaction (thresholdSource=unknown-model, as the Qwen3.8 runs did). At 327680 that is about 242K.
- Claude Code t6 at 50K, 56K and 60K: compacts 3 times and Claude Code's rapid-refill breaker ends the session; t6 writes 10-12K-token files in one call and about 15K tokens remain after a compaction, so small windows refill at once. Not a model fault; at 100K t6 needs no compaction (peak 28K) and passes.
- Read-heavy session (compact.ps1, 21 files of this repo, 100K window): 1 compaction (64.6K to 17.2K), the model re-read what it needed and answered 5/5 questions from the files, no error, 59 s.

Effort comparison in OpenCode (2 runs each, all pass):
| effort | t1 time | t1 reasoning chars | t5 time | t5 reasoning chars |
|---|---|---|---|---|
| low | 10, 14 s | 617, 1,985 | 38, 100 s | 20K, 59K |
| high | 15, 14 s | 3.6K, 3.2K | 82, 130 s | 54K, 85K |
| xhigh | 15, 11 s | 3.1K, 0.8K | 33, 29 s | 18K, 17K |
xhigh was fastest on the puzzle with the least thinking; high thought most. Small sample; TASK-052 can settle it.

Image from OpenCode: opencode run 'question' -f web.png / invoice.png: both answered right (EPAL 11,40 EUR min 50; invoice 2026/0457, 14 ottobre 2026, 2.171,60 EUR). The model entry needs modalities input [text, image] (plus attachment true): without it OpenCode answers that the model does not support image input. Note: -f takes several values, so the message goes before -f.

Mac (AC3): not run, needs the owner at the Mac.

Config changes to switch the clients to Qwen4 (not applied; the trial files in spike/task-051 hold them):
```diff
--- config/opencode.json (models.local-coder and local-light)
-          "limit": { "context": 163840, "output": 32000 },
-          "options": { "reasoningEffort": "medium" }
+          "limit": { "context": 327680, "output": 32000 },
+          "attachment": true,
+          "modalities": { "input": ["text", "image"], "output": ["text"] },
+          "options": { "reasoningEffort": "high" }
--- config/claude-settings.json
-    "CLAUDE_CODE_MAX_CONTEXT_TOKENS": "163840",
+    "CLAUDE_CODE_MAX_CONTEXT_TOKENS": "327680",
     (CLAUDE_AUTOCOMPACT_PCT_OVERRIDE 80 and CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS 8000 unchanged; the model picker description says Qwen4 and 320K)
--- config/llama-swap.yaml (local-coder, if Qwen4 replaces Qwen3.8)
-  ctx: 163840
+  ctx: 327680
   model, flags and sampling as the local-qwen4 entry; no env LLAMA_ARG_CHAT_TEMPLATE_KWARGS (medium is invalid for Qwen4; the template default is high);
   no --chat-template-file (the GGUF template handles a later system message)
```
- The read cap stays at 8000: larger reads fill the window faster per step, and nothing in these runs hit the cap.
- If local-coder-vision also moves to Qwen4 it becomes the same entry (320K with the projector), so local-coder and local-coder-vision can merge.

Mac (AC3), 2026-12-10, owner on the Mac mini over the tailnet (router identity, no key): OpenCode with spike/task-051/opencode.trial.json (local-qwen4), interactive session on a copy of ts-demo with the t1 prompt: edit finished, npm test 8/8 (6 new), hidden t1 tests 5/5; 'node -e' was asked before running (permission list applies); no errors or warnings. opencode-local.sh always loads config/opencode.json, so the run set OPENCODE_CONFIG, LOCAL_AI_ROUTER_URL and LOCAL_AI_ROUTER_KEY=tailscale-identity by hand.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Qwen4 (local-qwen4 trial entry: Q4_K_M, 320K, q4_0 cache, MTP 4, vision) works in both coding clients through the router. OpenCode on the PC and on the Mac over the tailnet: multi-file edits with tests pass, the permission list still asks, images are read once the model entry declares image input. Claude Code: t1/t2 pass; compaction works at large windows (small windows plus t6's 10-12K-token writes trip its refill breaker, not a model fault). Effort: Qwen4 has no 'medium' (400), template default is high; xhigh was fastest on t5 in a small sample. The client config diffs to switch to Qwen4 are in the notes, not applied to the installed configs.
<!-- SECTION:FINAL_SUMMARY:END -->

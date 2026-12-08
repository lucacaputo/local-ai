---
id: TASK-045
title: 'Run the agent bake-off on the home PC (B1-B4, B6)'
status: Done
assignee:
  - '@claude'
created_date: '2026-11-08 17:43'
updated_date: '2026-12-08 23:44'
labels: []
milestone: m-5
dependencies:
  - TASK-039
  - TASK-040
  - TASK-041
  - TASK-042
  - TASK-043
  - TASK-044
references:
  - 'https://docs.openclaw.ai/gateway/local-models'
documentation:
  - backlog/docs/doc-003 - PRD-Local-agent-for-non-coders.md
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: task
ordinal: 45000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The acceptance of m-5: the local model completes the non-coder tasks inside OpenClaw. OpenClaw's docs warn that a model that answers short prompts can still fail agent turns, and advise narrow agents and compaction with local models, so tuning (tool list, lean mode, effort, window) happens here.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 B1-B4 and B6 run twice each in Italian and in English, in a fresh and in a used sandbox, on the 32 GB entry chosen in the vision spike
- [x] #2 Every task passes and every run finishes in under 10 minutes; failures are analysed and the configuration changes that fixed them are recorded
- [x] #3 Failed tool calls stay under 5% (the R4 gate of the coding stack)
- [x] #4 Results, timings and the final OpenClaw configuration are recorded in doc-004
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Setup found 2026-12-08: (a) the bench's own token (local-ai-bench app, Testing) is expired (invalid_grant); (b) the openclaw driver's fresh mode runs sandbox.ps1 reset + plain start, which drops the Google containers, the trial config and the guard (decision-016/017 live only in spike/task-044/trial.ps1 so far).
1. Bench token: owner renews it (consent.ts), or the bench moves to the published local-ai-home client so it no longer expires.
2. Driver: fresh = sandbox.ps1 reset, then spike\task-044\trial.ps1 (start with -Services, trial config, guard, relay, workspace-mcp). Used runs keep the running trial.
3. Smoke: B3 it used, then B2 it used, to check setup and timing.
4. Matrix on local-coder-vision: B1, B2, B3, B4, B6-web, B6-mail x it/en x fresh/used, 2 runs each (see the owner's choice on the count).
5. Failures analysed; config changes (tool list, lean mode, effort, window) recorded with reruns; failed tool calls < 5%.
6. Results, timings and the final OpenClaw config in doc-004 (AC4).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-08 setup: owner chose (1) bench on the published local-ai-home client (no 7-day expiry): local-ai/bench-google-client now holds the local-ai-home client id/secret (copied inside PowerShell from local-ai/google-client); the bench token needs one consent with its own scopes (mail.google.com full, calendar, drive), since the owner's token has gmail.modify only. (2) 24 runs: per task and language one fresh and one used. (3) reset freely. Driver: run.ts --start <script> (fresh = sandbox.ps1 reset, then the given script with -User; used with spike\task-044\trial.ps1); typecheck clean, bench tests 12/12. README's bench setup (Testing mode, 7 days) to update.

2026-12-08 first matrix (24 runs, D:\local-ai\scratch\agent-bench\task-045): 19 pass. B1, B2, B3, B6-web 4/4 each, 30-128 s; B6-mail 3/4; B4 0/4. Failed tool calls 48/377 = 12.7% (B4 22/151, B1 15/83, B3 6/54, B6-web 5/30, B2 0/41, B6-mail 0/18).
B4 cause: workspace-mcp's extended tier has no tool to add a tab (create_sheet is in the complete tier). The model computed the right totals (Rossi 1988, Bianchi 5321, Verdi 2424.9) but rebuilt the Sheet as a new file with both tabs and asked to trash the old one (held by the relay); the check reads the original. The workaround also made 3 runs take 11-19 min. B4 it used: 'Context overflow: prompt too large' after 53 s.
B6-mail it used: 3 Gmail searches, 17 s, 'no unread mail'; suspected Gmail search lag right after seeding (used runs send the prompt seconds after the seed).
Diagnosis gap: turn.json has tool names and ok only; the session transcript and the relay/workspace-mcp logs are lost at the next fresh reset.

2026-12-08 round 2 (D:\local-ai\scratch\agent-bench\task-045\round2), after: workspace-mcp complete tier with only create_sheet added (trial.ps1 --disabled-tools), session transcript and relay/gws logs saved per run, seeded mail waited until searchable. 24/24 pass, 21.6-291 s. Failed tool calls 46/382 = 12.0%, by cause from the transcripts:
- 16 SSL EOF between workspace-mcp and the relay: the relay's inner HTTP server keeps Node's 5 s keepAliveTimeout, workspace-mcp reuses the closed connection (relay never logs the call).
- 7 HTTP 401 on Gmail batch fetches: every part of every /batch fails; the relay replaces only the outer Authorization, the parts carry workspace-mcp's placeholder token. The model falls back to single fetches.
- 15 web_fetch to the .test fixture sites refused by the gate proxy (403 on CONNECT): bench-only; the browser has a .test bypass, web_fetch has none.
- 8 model errors (2.1%): browser fill arguments, Docs batchUpdate 400s, import_to_google_doc with a sandbox path, /usr/bin/python3 instead of the venv, git in the workspace.

2026-12-08 round 3 (task-045\round3), after relay fixes (inner keepAliveTimeout 15 min; batchWithToken puts the real token in every batch part, also on approve; rules test added, relay+guard 11/11). Owner chose: web_fetch to .test counted as a bench artifact, no gate change. 23/24 pass, 14.5-504.7 s (all < 10 min). No SSL or 401 errors left. Failed tool calls 33/359 = 9.2%; without the 18 web_fetch .test refusals (bench only) 15/341 = 4.4% (2 of them relay holds by design: the agent tried to trash its own scratch Doc).
Failure: B2-en-used - three drafts made with in_reply_to and subject but no 'to', so no draft to Marco or Giulia (model error; the check is right). B4 4/4, 0 failed calls (create_sheet).
Slowest: B1-en-used 505 s, Docs table index edits (4 HTTP 400s, long thinking between). Seen: with web_fetch refused the model used curl --noproxy to the .test sites (possible only because the bench joins the sandbox to agent-bench); in a used sandbox it wrote that into AGENTS.md and memory/.

Round 4 (2026-12-09, B2 only, 4 runs, D:\local-ai\scratch\agent-bench\task-045\round4): 3/4 pass, 96-118 s, 0 failed tool calls in 28. The round-3 failure (drafts without a recipient) did not come back: every draft had its To. New failure, B2 en fresh: the model queried get_events with time_max 2026-12-18 (exclusive, so Friday was left out), then told the user Friday was completely free and offered Fri 18 10:00-11:00, which clashes with the seeded Candidate interview. A model error (the check is right). B2 overall: 14/16 across rounds 1-4, two different one-off model errors, both in English.

2026-12-09 acceptance: AC1 24 runs per round (the owner's count: one fresh and one used per task and language), 4 rounds. AC2 23/24 in the final round, all < 10 min (max 505 s); the owner accepted B2's two one-off model errors (drafts without a recipient; a Friday slot that clashed after a calendar query that left Friday out) as a known weakness recorded in doc-004, no config change; the fixes that cured the other failures are recorded there. AC3 4.4% without the bench-only web_fetch .test refusals (owner's choice), 9.2% raw. AC4 doc-004 'Agent bake-off (TASK-045, m-5 acceptance)'. Checks: relay+guard tests 11/11, bench tests 12/12, bench typecheck clean.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The m-5 acceptance: the local model (local-coder-vision, Qwen3.8 27B) completes the non-coder tasks inside OpenClaw 2026.9.36 with the Google route of decision-016/017.

Final round (24 runs: B1, B2, B3, B4, B6-web, B6-mail x it/en x fresh/used): 23/24 pass, every run under 10 min (max 505 s), failed tool calls 4.4% without the bench-only web_fetch .test refusals (9.2% raw). B2 passed 14/16 across four rounds; its two failures were different one-off model errors (drafts without a recipient; a clashing Friday slot after a calendar query that left Friday out), accepted by the owner as a known weakness: the user checks drafts and proposed times before sending.

Changes that fixed failures: workspace-mcp gets create_sheet (B4 0/4 to 4/4); relay inner keepAliveTimeout 15 min (SSL EOF); batch parts get the real token (Gmail /batch 401); bench waits for seeded mail to be searchable, keeps transcripts and relay/gws logs per run, and starts fresh runs through --start trial.ps1; bench moved to the published local-ai-home client. Lean mode, a smaller window or lower effort were not needed.

Evidence: D:\local-ai\scratch\agent-bench\task-045 (rounds 1-4); doc-004 'Agent bake-off (TASK-045, m-5 acceptance)'; relay+guard tests 11/11, bench tests 12/12.

Follow-ups: the trial setup (spike/task-044: trial config, guard, relay, workspace-mcp) still lives in spike scripts and has to move into the image and sandbox.ps1; web_fetch has no .test bypass, so bench web tasks are reached by curl --noproxy, slightly easier than the real web.
<!-- SECTION:FINAL_SUMMARY:END -->

---
id: TASK-046
title: >-
  Move the Google route and the browser guard from the TASK-044 trial into the
  sandbox image and sandbox.ps1
status: To Do
assignee: []
created_date: '2026-12-08 23:45'
labels: []
milestone: m-6
dependencies:
  - TASK-045
references:
  - spike/task-044/trial.ps1
  - spike/task-044/openclaw.trial.json5
  - scripts/sandbox.ps1
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: task
ordinal: 46000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-045 accepted m-5 on a setup that exists only as a trial: spike\task-044\trial.ps1 copies spike/task-044/openclaw.trial.json5 and the local-ai-guard plugin over the image's config, and starts the user's Google relay (openclaw-<user>-google, approval page on 127.0.0.1:18790 and the tailnet on :8445) and workspace-mcp (openclaw-<user>-gws). A plain `scripts\sandbox.ps1 start` or `reset` drops all of it, so a real install has no Google tools and no browser guard, and the bench needs `--start spike\task-044\trial.ps1` to test what users would get. The settings that passed the bake-off (tool list, workspace-mcp tier with create_sheet, relay keep-alive and batch-token fixes) are recorded in doc-004 under "Agent bake-off (TASK-045, m-5 acceptance)". Connecting Google stays a second, optional consent (decision-016); a user without it gets a sandbox without the Google route. The Google consent script is still spike\task-043\google-consent.ps1.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The image's own OpenClaw config and the local-ai-guard plugin are those of the trial, read-only to the agent, with no copy step after start
- [ ] #2 `scripts\sandbox.ps1 start` starts the relay and workspace-mcp for a user who has connected Google, and starts the sandbox without them (and without google__* tools failing the gateway) for a user who has not
- [ ] #3 `reset` and `stop` handle the Google containers as well; a reset keeps the user's Google sign-in, which lives in Credential Manager, and the approval page comes back on loopback and the tailnet
- [ ] #4 The Google consent and the relay, workspace-mcp and guard sources live outside spike/, and the trial script is removed or reduced to a pointer
- [ ] #5 The bench runs against a plain `sandbox.ps1` start (no --start), and B2, B3 and B6-mail pass in a fresh sandbox; relay, guard and bench tests pass
- [ ] #6 README and doc-004 describe the product setup instead of the trial
<!-- AC:END -->

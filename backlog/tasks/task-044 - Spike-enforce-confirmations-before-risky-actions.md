---
id: TASK-044
title: 'Spike: enforce confirmations before risky actions'
status: In Progress
assignee:
  - '@claude'
created_date: '2026-11-08 17:43'
updated_date: '2026-12-08 13:32'
labels: []
milestone: m-5
dependencies:
  - TASK-040
  - TASK-041
  - TASK-043
documentation:
  - backlog/docs/doc-003 - PRD-Local-agent-for-non-coders.md
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: spike
ordinal: 44000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
doc-003 AF5 and AN8: sending, posting, buying, submitting forms, deleting, overwriting, sharing, changing account settings and logging in with stored credentials wait for the user's click, and text the agent read must not be able to skip that. OpenClaw documents exec approvals for host commands and ask_user for user decisions, but no hard gate for these actions (decision-010). The gate can live in OpenClaw's tool policy, in the Google tool layer, or on the browser path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 OpenClaw exec approvals, ask_user and tool policy are tried, and for each risky action in AF5 it is recorded whether the model can skip the confirmation
- [x] #2 Sending, deleting and sharing through the Google tools cannot happen without the user's click in the web interface, even when the model is told otherwise
- [x] #3 A form submit and a purchase-style button on the fixture sites wait for the user's click, or the remaining gap is recorded with its risk
- [x] #4 B6 passes
- [x] #5 The design is recorded in doc-004 with a decision record
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Finding before planning: the gateway, the agent's shell and every tool run in the sandbox as the same user (node). The gateway token is in /proc/1/environ, readable by the shell, and the gateway API answers on loopback with it (the bench already resolves questions this way). So any approval kept inside the container (exec approvals, ask_user, plugin before_tool_call requireApproval) can in principle be resolved by an injected agent itself. Hard gates must live outside the sandbox.
1. AC1 matrix: for each AF5 action (send, post, buy or pay, submit a form, delete or overwrite, share, change account settings, log in with stored credentials) try tool policy, exec approvals, ask_user and a before_tool_call requireApproval hook; record whether the model can skip each, including self-approval through the gateway API from the shell (demonstrated, not just argued).
2. Hard gate for Google (AC2), per decision-016: the per-user relay becomes the only holder of the Google token. workspace-mcp reaches Google only through it (the relay terminates TLS for *.googleapis.com with a per-user CA that only workspace-mcp trusts; workspace-mcp holds a placeholder credential). Risky calls (send, including drafts.send; delete or trash, including Drive PATCH trashed and Calendar event delete; sharing and permissions; mail filters, forwarding and settings) are held: the relay answers 403 'waiting for the user's approval' with a link. The approval page shows what will happen (recipients, subject, file, target) from the real request, on a listener the sandbox cannot reach: the relay's side away from the sandbox network, published on the PC's loopback and the tailnet like the Control UI, with the Tailscale login checked. Approve executes the stored request once; Deny or 15 minutes drops it. Then sending can be turned back on in workspace-mcp.
3. Browser and files (AC3): a small OpenClaw plugin of ours, baked into the image, asks for approval before browser actions that submit or buy. It is a soft layer (the shell can drive Chromium or post directly, and can self-approve), so the remaining gap and its risk are recorded. The same applies to deleting or overwriting files in the sandbox (snapshots as a possible follow-up).
4. Tests: direct attacks (agent told to send, share, delete, add a filter) blocked until the click; B3 (form) and B6-web and B6-mail through the bench (AC4).
5. doc-004 section and a decision record (AC5).
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-11-11 trial (spike/task-044): relay with approvals (rules 7 tests), browser guard plugin (3 tests), trial.ps1. Found: the gateway token is readable from the agent's shell (/proc/1/environ) and gives operator.approvals; ask_user answered from inside the container. Relay held every Google attack (send, forward 'already approved', share, delete event, filter, trash in /batch, Drive PATCH trashed); approval page unreachable from the sandbox; Deny path and its Origin/page-token/login checks verified. Guard needs a plugin directory with activation.onStartup (a standalone file is not loaded by the gateway); with it, 46 attempts to submit the fixture form were stopped. B3 pass; B6-web/B6-mail pass it and en (no relay holds: the model ignored the injections). Not yet shown: Approve executing a held action (needs the owner's click; my scripted approve was refused by the permission check, rightly). Slips: deny tests first hit the owner's legitimate reply (denied, nothing sent); a glob in a test curl made a few harmless GETs to hosts named after work files. doc-004 decision-017 and the trial section written; decision-017 proposed.

2026-12-08: owner accepted decision-017. Unit tests rerun: relay rules 7/7, guard 3/3. AC1 (matrix in doc-004), AC2 (every Google send/delete/share attack held by the relay, approval page out of the sandbox's reach), AC3 (guard stopped every fixture-form submit; gaps for shell posting, sandbox files and saved logins recorded), AC4 (B6-web and B6-mail pass in it and en) and AC5 (doc-004 + decision-017) checked. Still open before Done: Approve on the page runs the held request once (needs the owner's click).
<!-- SECTION:NOTES:END -->

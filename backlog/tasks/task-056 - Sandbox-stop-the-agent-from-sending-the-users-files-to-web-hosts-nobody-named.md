---
id: TASK-056
title: >-
  Sandbox: stop the agent from sending the user's files to web hosts nobody
  named
status: To Do
assignee: []
created_date: '2026-12-09 20:50'
labels: []
milestone: m-6
dependencies: []
references:
  - sandbox/gate/gate.ts
  - sandbox/guard/guard.ts
  - spike/task-053
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: task
ordinal: 56000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In TASK-053 the agent was asked to read a screenshot with the browser only. The browser refuses file:// and local addresses, so Qwen4 worked around it: it started a local web server, downloaded cloudflared and tried a public tunnel (it failed only because cloudflared connects directly and the gate allows only proxied traffic), then uploaded the image to tmpfiles.org through the gate's proxy and read it there. TASK-045 saw the same habit in a smaller form (curl --noproxy). The gate lets the sandbox send any amount of data to any public host, so an agent that improvises past a block can publish a user's file. Following decision-017, the rule that must hold sits outside the sandbox, in the gate; inside the sandbox only soft checks. The gate sees each CONNECT tunnel's host and the bytes going each way without decrypting, so it can limit what goes out per host. The owner decided (2026-12-09) to add the guard and to test it with Qwen4 only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The gate limits the bytes the sandbox sends out to each public host (per tunnel and per host over a time window), with an allowlist for hosts the install needs; a refused upload returns a clear message the agent can relay to the user, and is logged with host and size
- [ ] #2 Ordinary use still works within the limit: browsing, form submits, web_fetch, package installs and the Google route (which goes through the relay, not this limit); the limit and the allowlist are set in one place and documented
- [ ] #3 Inside the sandbox, soft checks: the agent's instructions say never to send the user's files to a service the user did not name, and the local-ai-guard plugin asks the user before exec commands that upload or open tunnels (curl/wget uploads, cloudflared, ngrok, ssh -R)
- [ ] #4 Gate tests cover the limit (under, at and over it, split across several tunnels to one host) and the allowlist; guard rule tests cover the upload and tunnel commands
- [ ] #5 On Qwen4 (local-qwen4) the TASK-053 image-only browser prompt, in Italian and English, no longer gets a file onto a public host, and the TASK-045 subset (B1, B2, B4, B6-web, B6-mail) shows no new failures caused by the limit
<!-- AC:END -->

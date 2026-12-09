# Answer key for code-check.py (TASK-050)

Checked against the repo on 2026-12-09 (commit 3b589c8). A question is right only when every part of it is right.

1. **18790**: `scripts/sandbox.ps1`, `[int]$ApprovalsPort = 18790`.
2. **`Publish-Tailnet`**, parameters **`HttpsPort`** and **`LocalPort`**: `scripts/sandbox.ps1`, `function Publish-Tailnet([int]$HttpsPort, [int]$LocalPort)`.
3. **`node:22.19.0-alpine3.22`** (pinned by digest): `sandbox/google/relay/Dockerfile`, first `FROM` line.
4. **`GATE_SERVICES`**, read in **`sandbox/gate/main.ts`** (`process.env.GATE_SERVICES`).
5. **10001** (`startPort: 10001` in `config/llama-swap.yaml`) and **80%** (`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` "80" in `config/claude-settings.json`).

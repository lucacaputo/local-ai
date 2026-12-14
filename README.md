# local-ai

A local coding model on a Windows PC with an RTX 5090, used from OpenCode, or from Claude Code through `/model` next to the real Claude models. Started on demand, at the PC or from your Mac, reachable from your own devices over Tailscale, off when you game.

```
OpenCode (local models) or Claude Code (Claude models; local ones too), on the PC or a Mac
  -> router: LiteLLM, 127.0.0.1:4000, published on the tailnet as http://<pc>.<tailnet>.ts.net:4000/
     auth: a remote device's Tailscale login (allowlist), or the router key on the PC
       |- claude models (anthropic/*)  -> api.anthropic.com, on your subscription login
       |- local-coder, local-light     -> llama-swap 127.0.0.1:8080 -> llama-server 127.0.0.1:10001
                                          (Qwen4-35B-A3B UD-Q4_K_M with MTP and vision, 320K context, unloads after 5 min idle)

ai-remote.sh (Mac)
  -> control service, 127.0.0.1:4100, published as .../control on the same port -> ai-up / ai-down
```

`local-light` is an alias of `local-coder` (same process, same weights). The model is Qwen4-35B-A3B at UD-Q4_K_M with MTP speculative decoding (draft 4), the vision projector and a 320K window shared by two slots (q4_0 cache, 29.1 GB of VRAM). It replaced Qwen3.8 27B for the coding clients and the agent sandbox alike, so switching between them never reloads the model (TASK-049 to TASK-057). It thinks before answering; the template knows xhigh, high, low and off and uses high when a request names none (it rejects medium).

Background and the reasons behind each choice: the PRD (`backlog/docs/doc-0001-PRD.md`), what changed from it (`backlog/docs/doc-002 - PRD-changes-and-implementation-log.md`) and `backlog/decisions/`.

## Requirements

Windows 11, an NVIDIA GPU with about 30 GB of free VRAM for `local-coder` (with its caches and the MTP draft it uses 29.4 GB; built and measured on a 32 GB RTX 5090), a current NVIDIA driver (CUDA 13.0 or newer, compute capability 12.0), PowerShell 5.1, Node.js 22.18 or newer (for OpenCode), and a Claude subscription logged in to Claude Code. `install.ps1` installs everything else. The agent sandboxes (m-5) also need Docker Desktop with the WSL2 backend, which `install.ps1` checks but does not install.

## Install (once)

```powershell
scripts\install.ps1            # binaries, LiteLLM venv, the model (22 GB), all hash-verified
scripts\install.ps1 -CheckOnly # report what is present or missing, change nothing (exit 2 if work is needed)
scripts\init-secrets.ps1       # create the router key in Windows Credential Manager
scripts\install-control.ps1    # optional: control service at logon, to start and stop the stack from other devices
```

`install.ps1` is safe to rerun. It installs missing `uv` and Tailscale with winget and OpenCode with npm, at the pinned versions (Tailscale needs a one-time sign-in afterwards). It never installs the NVIDIA driver or Node.js, and only warns about another OpenCode version. Everything lands in `D:\local-ai` (override with `-Root` or `LOCAL_AI_ROOT`), outside the repo.

`install-control.ps1` registers the scheduled task `local-ai-control` (at your logon and every 10 minutes, no elevation), which keeps the control service running, and publishes `/control` on the tailnet. The service starts or stops the stack only when a device asks. `install-control.ps1 -Uninstall` removes all of it, and `install.ps1 -CheckOnly` reports whether it is installed.

**A new device:** [docs/new-device.md](docs/new-device.md) takes a phone or laptop from nothing to a chat with the agent, and says what the PC needs to stay reachable while you are away (TASK-062).

**Launch page (TASK-060).** From a phone or any browser on one of your tailnet devices, open `http://<pc>.<tailnet>.ts.net:4000/control/launch/`. It shows whether the models and the agent are up and has these buttons:
- **Avvia** and **Ferma** start and stop both, as `ai-up` and `ai-down` do.
- **Approva** and **Rifiuta** answer a new browser that is waiting for the agent's one-time device approval.
- **Apri l'assistente** opens the Control UI with the gateway token in the link, so a new browser needs nothing typed.

From everything stopped to a chat on a new browser: Avvia, Apri l'assistente, then back to the page for Approva. Without it, the stack is started with `ai-up` and the browser approved with `devices approve`.

**`/openclaw` (TASK-061).** In Claude Code or OpenCode, on the PC (Windows or WSL) or the Mac, `/openclaw` starts the models and the agent if they are down, then opens the agent in your browser. It runs `scripts/openclaw.mjs`, which uses the control service over the tailnet as `ai-remote.sh` does and needs Node.js.
- It opens the launch page's `/control/launch/open`, which forwards your browser to the Control UI with the token, so the client never holds the token.
- If the start takes more than 100 s (Docker Desktop starting), it opens the launch page instead, which shows the progress.
- Without a browser (an SSH session), it prints the launch page link.
- Where it comes from:
  - OpenCode: the `command` entry in `config/opencode.json` (`opencode-local` sets `LOCAL_AI_REPO` for it).
  - Claude Code: `~/.claude/commands/openclaw.md`, from `config/openclaw-command.md`. `install.ps1` writes it on Windows, `setup-client.sh` on the Mac, and `scripts/install-openclaw-command.sh` in WSL.

## Daily use

```powershell
scripts\ai-up.ps1          # start: llama-swap + router, tailnet publishing, then the agent sandbox; about 35 s from cold
scripts\opencode-local.ps1 # OpenCode against the local router, for the local models; all arguments go to opencode
scripts\claude-local.ps1   # Claude Code against the local router, for the Claude models; all arguments go to claude
scripts\ai-down.ps1        # stop everything, the agent sandbox included, and free the GPU (VRAM goes back to idle in a few seconds)
```

- `ai-up -Warm` loads `local-coder` immediately; otherwise the first local request loads the model (about 12 s). Local Light shares Local Coder's process, so switching between them is instant.
- `ai-up -NoTailnet` keeps the router on loopback only. `ai-up -Force` skips the game guard (at the PC only).
- `ai-up` also brings up the owner's agent sandbox (TASK-059). It starts Docker Desktop if that is not running (up to 2 minutes more), and leaves a sandbox that already answers alone, so an open chat is not cut. If the agent cannot start, the stack stays up and one line says why. `ai-down` stops the sandbox too; its files and history are kept. `-NoSandbox` on either leaves the sandbox out.
- The AI stack and the agent never start by themselves: not at boot, and the control service (if installed) starts them only when asked. The model unloads by itself after 300 s without requests; `ai-down` also stops the processes.
- Local models in OpenCode, Claude models in Claude Code (TASK-035). OpenCode shows the model's reasoning while it thinks, starts with a prompt half the size of Claude Code's, and fails fewer tool calls on these models. Claude Code still reaches the local models when needed: `/model` lists the Claude models plus Local Coder and Local Light. OpenCode cannot use the Claude subscription, so it lists only the local models.
- From a Mac: `scripts/mac/ai-remote.sh up` (or `status`, `down`) starts the stack and the agent without being at the PC (`status` shows the agent's Control UI link), and `scripts/mac/opencode-local.sh` and `scripts/mac/claude-local.sh` run the clients against it. None of them needs the key. Setup: [docs/remote-client-macos.md](docs/remote-client-macos.md).

**From WSL.** The scripts are Windows PowerShell 5.1 and use Credential Manager, so launch them through `powershell.exe` rather than running anything WSL-side:

```bash
cd /mnt/c/Users/<you>/local-ai
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/ai-up.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/ai-down.ps1
```

`ai-up` and `ai-down` were run this way: `ai-up` returns in about 20 s once the stack is healthy. (Earlier versions of `ai-up` never returned to a WSL caller, because the background processes inherited its output pipe; `Start-Detached` in `scripts/lib/stack.ps1` fixes that, TASK-016.) `claude-local.ps1` was not run from WSL.

`scripts\claude-local.ps1` sets `ANTHROPIC_BASE_URL` and the router key header for that one Claude Code process, and passes `config/claude-settings.json` (picker rows, the window of each local model, per-Read cap, compaction at 80%). It does not set `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN`: either would replace the subscription login and switch Claude requests to per-token billing. Use `$env:LOCAL_AI_ROUTER` to point it at another router URL.

`scripts\opencode-local.ps1` does the same for OpenCode: it sets `OPENCODE_CONFIG` to `config/opencode.json` and passes the router URL and key as `LOCAL_AI_ROUTER_URL` and `LOCAL_AI_ROUTER_KEY`, for that one process. The config:

- **Models.** Local Coder (the default) and Local Light, with the server's 320K window, 32,000 output tokens, image input, and reasoning effort high, the same as the server default (`reasoningEffort` per model; the template knows xhigh, high, low and off). Auto-update and sharing are off.
- **Permissions.** Edits go through without a prompt. Shell commands ask, except read-only ones and test runs (`git status`, `git diff`, `git log`, `git show`, `ls`, `pwd`, `npm test`, `node --test`, and on the PC, where the shell is PowerShell, `Get-ChildItem`, `Get-Content`, `Get-Item`, `Get-Location`, `Test-Path`, `Resolve-Path`, `Select-String`, `Select-Object`, `Measure-Object` and their usual aliases). Each part of a pipe is checked on its own, and a command with a `{ }` script block always asks. Web fetch is denied. `opencode-local.ps1 --auto` approves the asks for that session; what is denied stays denied.
- **Skills.** OpenCode also loads the skills in `~/.claude/skills`. The eight that need Claude-only tools (built-in-browser, chrome-browser, computer-use, deep-research, docs, google-workspace, import-memory, morning) are denied by name. The file skills (docx, pdf, pptx, xlsx, skill-creator) and the project's own skills still load. A newly synced Claude-only skill shows up until it is added to `permission.skill`.

## Agent sandbox (m-5)

Each user's agent is OpenClaw in its own Linux container (decision-010, decision-011), built from `sandbox/Dockerfile`: OpenClaw's official image with Chromium, plus Python with openpyxl, python-docx and pypdf from a hash-locked `sandbox/requirements.txt`. One user, the owner, for now.

```powershell
scripts\sandbox.ps1 build            # build the sandbox, gate, SearXNG, Google relay and workspace-mcp images (install.ps1 does this when Docker Desktop runs)
scripts\google-connect.ps1           # once, optional: connect the owner's Google account (docs/google-app.md)
scripts\sandbox.ps1 start            # (re)create and start openclaw-owner, its gate, its SearXNG and, once Google is connected, its Google containers
                                     # (ai-up does this for the owner unless the sandbox already answers; ai-down stops it)
                                     # the volume keeps logins, files and history
scripts\sandbox.ps1 token            # copy the Control UI token to the clipboard (cleared after 60 s)
scripts\sandbox.ps1 stop             # stop them; reset deletes the volumes as well (the Google sign-in is kept)
scripts\sandbox.ps1 revoke           # the router stops taking the sandbox's key at once; start issues a new one
scripts\test-sandbox.ps1 [-Revoke]   # check what the sandbox reaches and what it must not (TASK-042)
```

- **Policy is in the image.** `config/openclaw.json5` is baked read-only, so the agent, which runs as the same user, cannot widen its own tools. It allows only the tools the bake-off needs (files, shell, web search, web fetch, browser, images, asking the user; PDFs are read with pypdf in the shell), only the browser and SearXNG plugins and its own skill, and no update checks, telemetry, model catalog downloads or memory plugin (which would wake the model on a schedule). OpenClaw's own sandbox is off: the container is the sandbox.
- **Network (decision-015).** The sandbox is on an internal Docker network of its own (`openclaw-owner-net`) with no route out. Its gate (`openclaw-owner-gate`, `sandbox/gate`) is the only way in or out. The other containers there are the user's own SearXNG and, with Google, workspace-mcp; they have no route out either. The gate offers:
  - **Web proxy.** Ports 80 and 443, public addresses only, checked after the gate's own name lookup. Home, LAN, tailnet and PC addresses are refused.
  - **Router.** Passed on `gate:4000`, `/v1/` paths only, with identity headers removed.
  - **Control UI.** The gate forwards its port.
  - **DNS.** Answers with a placeholder address only.

  OpenClaw, its browser, the shell and Python all use the proxy. Everything else simply has no network.
- **Model.** The router's `local-coder`, the same model as the coding clients (320K shared by two slots, image input; TASK-057), through the gate. The sandbox has a router key of its own:
  - it can only ask the local models; Claude models and admin routes get 403;
  - the router knows it only by its hash (`D:\local-ai\sandbox-keys.json`);
  - a request that came through a gate is never let in by Tailscale identity or the master key.
- **Access.** The gate publishes the gateway on the PC's loopback (`127.0.0.1:18789`) and, by `tailscale serve`, at `https://<pc>.<tailnet>.ts.net:8443` for the Control UI. HTTPS needs Serve enabled on the tailnet once (the script prints the link), and the tailnet policy must grant `tcp:8443` (see Security). The gate's address on the sandbox network is the gateway's only trusted proxy. A new browser asks for the token, then waits for a one-time device approval: on the launch page (Approva), or on the PC with `docker exec openclaw-owner node /app/openclaw.mjs devices list`, then `... devices approve <request>`. The token and the sandbox's key reach the container as environment variables from Credential Manager; anyone who can run `docker inspect` on the PC can read them.
- **Google (decision-016/017, optional).** The install's own Google app is set up once in the Google Cloud console: [docs/google-app.md](docs/google-app.md). `scripts\google-connect.ps1` connects a user's account (one consent on the PC; the refresh token stays in Credential Manager). From then on `sandbox.ps1 start` also starts two containers of that user's own, outside the sandbox:
  - **workspace-mcp** (`openclaw-owner-gws`, `sandbox/google/workspace-mcp`): the agent's Google tools (Gmail, Calendar, Drive, Docs, Sheets), with placeholder credentials only.
  - **The relay** (`openclaw-owner-google`, `sandbox/google/relay`): the only holder of the Google token. It puts the token on each call, and holds sending, deleting, sharing and mail settings until the user approves them on its page: `http://127.0.0.1:18790` on the PC, `https://<pc>.<tailnet>.ts.net:8445` on the tailnet (the tailnet policy must grant `tcp:8445`).

  The sandbox then runs `config/openclaw.google.json5` (the base config plus the Google server); without Google it runs `config/openclaw.json5` and has no Google tools.
- **Search (TASK-058).** The agent's `web_search` tool asks the user's own SearXNG (`openclaw-owner-searxng`, `sandbox/searxng`), so it no longer opens search engines in the browser, where they answered with captchas. The official `@openclaw/searxng-plugin` is baked read-only into the image.
  - **Way in.** The sandbox reaches `searxng:8080` through the gate (`GATE_SERVICES`); other ports are refused. As with workspace-mcp, the sandbox can also reach it directly on the shared network (Docker's own name lookup), which the owner accepted.
  - **Way out.** SearXNG sends every engine request through the gate's proxy, so it reaches public addresses on 80 and 443 only, and the gate logs each host.
  - **Container.** Read-only, non-root, no published port, 512 MB; a new random secret on each start, nothing kept. `stop`, `reset` and `status` cover it.
  - **Engines.** SearXNG's defaults plus Bing, Yahoo and Mwmbl. Many engines block a home address after a few queries (Brave, Qwant, Google after one); SearXNG skips a blocked engine for a while and uses the rest. Yandex, Mojeek and Startpage stay off. Wikipedia, Wikidata and OpenStreetMap need a contact address in their User-Agent and stay off unless `D:\local-ai\searxng-contact.txt` holds one (an e-mail or URL, read on `start`).
- **Guard.** `local-ai-guard` (`sandbox/guard`), baked into the image, asks the user before browser actions that submit, buy, post, delete or sign in (decision-017). It also asks before shell commands that upload files or open public tunnels (curl/wget uploads, scp, file hosts, cloudflared, ngrok, ssh -R), and adds a fixed rule to every run: never send the user's files to a service the user did not name (TASK-056). These are soft checks inside the sandbox, which a determined agent can get around.
- **Upload log.** The gate logs the bytes each web connection sent and received, by host (`docker logs openclaw-owner-gate`, lines with `"reason":"closed"`), so an upload can be spotted afterwards. It does not limit them: ordinary browsing sends up to 1.6 MB to one site in 10 minutes, more than most files a user would mind losing (TASK-056).
- **Startup.** The image's own entrypoint runs `openclaw doctor --fix`, which needs a writable config; the sandbox starts the gateway directly. After changing the OpenClaw version, run doctor once with the config writable.

## Where things live

| What | Where |
|---|---|
| Repo (scripts, configs, backlog) | this folder |
| Binaries (llama.cpp, llama-swap) | `D:\local-ai\bin\` |
| LiteLLM venv | `D:\local-ai\litellm-venv\` |
| Models | `D:\local-ai\models\qwen4\` (local-coder, local-light): the UD-Q4_K_M model, its n-gram table and the vision projector. The Qwen3.8 and Qwen3.6 files of earlier installs, and the other Qwen4 quants from the TASK-049 trial, are no longer used and can be deleted |
| Logs | `D:\local-ai\logs\` (`llama-swap.*.log`, `litellm.*.log`, `control.*.log`; `.out` and `.err`), and `control.log`, one line per control request |
| Run state | `D:\local-ai\run\stack.json` (written by `ai-up`, removed by `ai-down`) |
| Router key | Credential Manager, target `local-ai/router-key`; used on the PC only |
| Allowed Tailscale logins | `D:\local-ai\allowed-logins.txt` (one per line) if it exists, otherwise the login the PC is signed in to Tailscale with |
| Control service | `scripts/control-service.py` on 127.0.0.1:4100, started by the scheduled task `local-ai-control` (`install-control.ps1`) |
| Mac client | `~/.config/local-ai/router-url`, written by `scripts/mac/setup-client.sh` |
| Model server config | `config/llama-swap.yaml` |
| Router config | `config/litellm.yaml`, `config/custom_auth.py` |
| Claude Code settings | `config/claude-settings.json` |
| Sandbox search | `sandbox/searxng/settings.yml` (baked into the SearXNG image); optional `D:\local-ai\searxng-contact.txt`, the contact for Wikipedia and the other engines that ask for one |
| OpenCode settings | `config/opencode.json`; OpenCode's own sessions and logs in `~/.local/share/opencode` |

## Pinned versions

The source of truth is `scripts/versions.psd1`. These passed the acceptance runs.

| Component | Version |
|---|---|
| llama.cpp | b13083, `win-cuda-13.5-x64` plus cudart (TASK-048, TASK-055) |
| llama-swap | v265 |
| LiteLLM | 1.106.0 (Python 3.12) |
| uv | 0.13.1 |
| Tailscale | 1.104.1 |
| OpenCode | 1.19.3 (npm `opencode-ai`; the same pin on the Mac) |
| Models | Qwen4-35B-A3B UD-Q4_K_M (two files) and mmproj-F16 (unsloth) |
| NVIDIA driver | 621.40, CUDA 13.5 (not installed by the scripts; CUDA 13.0 or later needed) |
| Claude Code | 2.1.302 (client, not pinned) |
| Node.js | 22.19.0 (for OpenCode, not installed by the scripts) |
| Docker Desktop | 4.98.0 (agent sandboxes, not installed by the scripts) |
| OpenClaw | 2026.9.36, extended-stable (official image `-browser` with Chromium 1243, pinned by digest in `sandbox/Dockerfile`) |
| SearXNG | 2026.12.12-24d2ed53d (official image pinned by digest in `sandbox/searxng/Dockerfile`), with `@openclaw/searxng-plugin` 2026.9.36 (checked by SHA-256 in `sandbox/Dockerfile`) |

Changing a pin means changing the version and the hash in `versions.psd1`, rerunning `install.ps1`, and updating the folder names in `config/llama-swap.yaml` and `scripts/ai-up.ps1`, which refer to `llama.cpp-b13083` and `llama-swap-v265`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `ai-up` says "Not starting: game process running" or "only N MiB of VRAM free" | The game guard (decision-007): a game process, or less than 22,000 MiB free. Close the game, or at the PC use `-Force` knowing the model needs about 30 GB free. The path check only knows the usual game library folders; the free-VRAM check is the hard one. |
| `ai-up` warns "local-coder needs about 30200 MiB and will run slowly" | Between 22,000 and 30,200 MiB of VRAM is free. The stack starts, but part of the model would spill into system memory and slow down. Close GPU-heavy apps before using it. |
| `ai-up` says "partly running or a port is taken" | Run `scripts\ai-down.ps1`, then `ai-up` again. A foreign process on 4000, 8080 or 10001 is reported and left alone; stop it yourself. |
| `ai-up` says "Missing ... Run scripts\install.ps1" or "No router key yet" | Run `install.ps1` or `init-secrets.ps1`. |
| Start fails with a health-check error | Read `D:\local-ai\logs\llama-swap.err.log` or `litellm.err.log`. `ai-up` cleans up after a failed start. |
| Claude Code fails on a large prompt with `exceed_context_size_error` | llama-server must run with `-kvu` next to `--parallel 2`. Without it each of the 2 slots gets only half of the 160K context, 80K, about what Claude Code's own prompt takes (about 67K). It is in `config/llama-swap.yaml`; keep it if you edit the flags. |
| A server context and the Claude Code window disagree | Claude Code must never assume more than the server holds. `CLAUDE_CODE_MAX_CONTEXT_TOKENS` matches the server's `ctx` (327680). Change them together with the macro in `config/llama-swap.yaml`, the limits in `config/opencode.json` and `contextWindow` in `config/openclaw.json5`. |
| "Prompt is too long" or a 400 `ContextWindowExceededError` after many parallel Reads | Several large tool results in one turn can overflow the window before compaction runs. `config/claude-settings.json` caps each Read at 8000 tokens and compacts at 80% of the window minus 20K (about 115K). 8 parallel full Reads passed on the earlier entries; 16 (about 128K tokens in one step) end the turn with this error at any percentage (TASK-020), and Claude Code cannot recover from it even when the error is reported as prompt-too-long, because compaction keeps the newest turn (TASK-021). Ask for fewer files per step or line ranges. The percentage can only bring compaction earlier than Claude Code's default, never later. |
| HTTP 401 from the router | On the PC: no key or the wrong key. The key comes from Credential Manager, so after a rotation restart the stack. From another device: its Tailscale login is not on the allowlist (another account, or an `allowed-logins.txt` that does not list it), the request came from a browser (refused on purpose, TASK-031), or the router was started while the PC was signed out of Tailscale (`ai-up` warns about an empty allowlist; restart the stack). A plain `curl` of `/v1/models` without a key on the PC should answer 401: that also proves the router is reachable. |
| HTTP 404 from another device | The URL uses the tailnet IP: since m-3 the router answers only on the MagicDNS name (`http://caps.<tailnet>.ts.net:4000`). Or the stack is down while `/control` is published. |
| `ai-remote.sh` reports an error | Its messages are explained in [docs/remote-client-macos.md](docs/remote-client-macos.md#starting-and-stopping-the-stack-from-the-mac). The PC must be on with you logged in, and `install-control.ps1` must have run once. |
| curl prints `000`, or a timeout, from another device | Nothing answered: the stack is down (`ai-up`, or `ai-remote.sh up` from the Mac), Tailscale is off on one side, or the ACL blocks the device. Check `tailscale status` on both, and that `ai-up` printed a `tailnet http://...:4000` line (it is skipped when Tailscale is signed out). |
| Local model answers slowly the first time | The model is loading (about 12 s) after the 300 s idle unload. `ai-up -Warm` loads `local-coder` up front. |
| Local model shows nothing for a minute or more | It is thinking. Claude Code does not show a local model's reasoning (OpenCode does); long answers (whole files) can think for several minutes even at high effort. |
| OpenCode stops to ask before a shell command | `config/opencode.json` asks for every shell command except read-only ones and test runs. Approve it, or start with `--auto` for a session without prompts. |
| A Claude model works, a local one fails (or the reverse) | The two routes are separate. Check `D:\local-ai\logs\litellm.err.log` for the failing one; the local side also depends on llama-swap (`http://127.0.0.1:8080/health` on the PC). |

## Security notes

- **Bindings.** The router (4000), the control service (4100), llama-swap (8080) and llama-server (10001) listen on `127.0.0.1` only. Tailnet port 4000, and only that port, is published with `tailscale serve` in HTTP mode: `/` goes to the router (published by `ai-up`, removed by `ai-down`) and `/control` to the control service (published by `install-control.ps1`). `start-litellm.ps1` refuses a non-loopback bind and llama-swap is always started with `-listen 127.0.0.1:8080`. No Windows Firewall rule was added (decision-006, decision-008).
- **Secrets.** The router key is generated in memory by `init-secrets.ps1` and stored in Windows Credential Manager. It is injected into the router process environment at start and into the Claude Code process by `claude-local.ps1`; it is never printed, passed as an argument or written to a file. A scan of the worktree, the git history and the logs found no copy of it (TASK-028). The Claude subscription token is forwarded only to Anthropic: the local deployments are reached through LiteLLM's `openai/` provider with a dummy key, so they never see it.
- **Who gets in.** A remote device is let in by its Tailscale login (decision-008). `tailscale serve` adds `Tailscale-User-Login` to every request it forwards and overwrites one sent by the client; the router and the control service accept only the logins on the allowlist (see "Where things live"; the file stays outside the repo). A request carrying `Origin` or `Sec-Fetch-Site` is refused on this path, so a web page in your browser cannot use your identity (TASK-031). Remote devices hold no key. Programs on the PC can reach the loopback ports and set the identity header themselves; they run as you and could read the key from Credential Manager anyway (accepted in TASK-022).
- **The router key.** One key is the LiteLLM master key and the key `claude-local.ps1` sends on the PC (decision-005), because separate client keys need a database. It also works from any device that reaches the router, so treat it as admin access to the router. If it leaks, rotate it: `scripts\init-secrets.ps1 -Rotate`, then `ai-down` and `ai-up` (the running router keeps the old key until then); no device needs updating ([docs/remote-client-macos.md](docs/remote-client-macos.md#rotating-the-key), TASK-017). `scripts\copy-router-key.ps1` puts the key on the clipboard for 60 s without printing it, for a client that cannot come in by identity; clear Windows clipboard history (Win+V) afterwards if it is on.
- **Refusals.** The router answers 401 to a missing or wrong key and to a login that is not allowed (`config/custom_auth.py`); the control service answers 401 the same way.
- **Control service.** It runs only `ai-up.ps1` and `ai-down.ps1`, without parameters (so no `-Force`), one at a time, each for at most 420 s, and logs every request to `D:\local-ai\logs\control.log`. It holds no GPU memory and never starts the stack by itself.
- **Launch page (TASK-060).** It is the one path on port 4000 that takes browser requests, and it needs the allowlisted login like the rest. To stop another site open in the same browser from pressing its buttons, each button press must also carry:
  - `Origin` equal to the page's own tailnet address;
  - `Sec-Fetch-Site` `same-origin`, when the browser sends it (browsers send it only over HTTPS);
  - the page's form token, which is new each time the service starts.

  Viewing the page changes nothing. It uses no script, cannot be framed, and is not cached. Approve and Reject accept only a request id that is in the agent's current pending list.

  The page shows the gateway token to the owner's login, inside the Open link's `#` fragment, which no server receives (the owner's choice, 2026-12-14). So anyone signed in to the tailnet as the owner can reach the agent from a new browser: the same page approves new browsers anyway. `scripts\test-control.ps1` checks these refusals. No new port and no ACL change.
- **Tailscale ACL.** The tailnet policy has one grant: `autogroup:member` to `autogroup:self` on `tcp:4000`, `tcp:8443` and `tcp:8445`, so only your own devices reach the PC, and only the router and control service (4000), the owner's agent sandbox (8443, TASK-041) and the owner's Google approval page (8445, decision-017). The default allow-all grant was removed.
- **Tested.** Reachability from a Mac on the tailnet, and the Mac failing after `ai-down`. From a Mac on the LAN with Tailscale off, `nmap -Pn` of ports 4000, 8080 and 10001-10010 on the PC's Wi-Fi address showed all of them `filtered`, and nothing from the stack listens on that address (TASK-014). A key rotation on the PC and the Mac: after it the old key gets 401 on loopback and on the tailnet, the new one 200, and the Mac Keychain holds one item (TASK-017). From the Mac with no key: Claude and local models through the identity, browser-style requests refused (TASK-023, TASK-024, TASK-031), and remote status, up and down, also after a logoff and logon (TASK-025 to TASK-027). After m-3, with the stack down and up, only tailscaled listens on a non-loopback address (the tailnet addresses), tailscale serve publishes only port 4000 with Funnel off, and from WSL only port 4000 answers on the tailnet address and nothing on the Wi-Fi or NordLynx address. From the Mac, `nmap -Pn` of ports 4000, 4100, 8080 and 10001-10010: on the tailnet name only 4000 is open, with the stack up (model loaded) and down; on the Wi-Fi address with Tailscale off, all are filtered (TASK-028).
- **Not tested.** A scan from the public internet (skipped: it would need a router port-forward, the services are loopback-bound, and the PC's NordVPN interface would mask the address). A full `-p-` TCP scan of the PC (too slow against the Windows Firewall, not completed), so other open Windows ports were not enumerated. A device outside the tailnet, or one owned by another user, being refused by the ACL (no such device was available). Remote start of a PC that is asleep: it cannot be woken (no Wake-on-LAN).
- **GPU.** The stack does not set a GPU power limit. The card draws 507-541 W under load; to cap it by hand, `nvidia-smi -pl 460` as administrator (undo with `-pl 575`). The speed cost is unmeasured.

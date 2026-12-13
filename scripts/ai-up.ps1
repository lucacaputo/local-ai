# Starts the local AI stack: llama-swap (model loads on first use) and the LiteLLM router, both on
# loopback, secrets injected from Credential Manager, then publishes the router on the tailnet. Then the owner's agent
# sandbox (TASK-059): Docker Desktop is started if it is not running, and the sandbox if its gateway does not answer
# (one that does is left alone). The agent failing does not undo the stack: one line says why it is not available.
# Nothing is started at boot; run scripts\ai-down.ps1 to stop everything and free the GPU.
#
#   scripts\ai-up.ps1 [-Warm] [-NoTailnet] [-Force] [-NoSandbox]
#     -Warm       load the model now instead of on the first request
#     -NoTailnet  do not publish port 4000 on the tailnet
#     -Force      start even if a game or other GPU work seems to be running
#     -NoSandbox  the model stack only, not the agent sandbox
param(
  [switch]$Warm,
  [switch]$NoTailnet,
  [switch]$Force,
  [switch]$NoSandbox,
  [int]$MinFreeVramMiB = 22000,                 # less than this: a game or other GPU work is running, refuse (decision-007)
  [int]$ModelMinFreeVramMiB = 30200,            # local-coder (Qwen4 at 320K with MTP, vision and 2 slots) holds 29.1 GB (TASK-050): warn below this
  [string]$GamePathPattern                      # override of the game-detection pattern (for tests)
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib\secrets.ps1"
. "$PSScriptRoot\lib\stack.ps1"
$clock = [Diagnostics.Stopwatch]::StartNew()
$root = Get-AiRoot
$repo = Split-Path $PSScriptRoot -Parent
$swapExe = Join-Path $root 'bin\llama-swap-v265\llama-swap.exe'
$swapUrl = 'http://127.0.0.1:8080'
$routerUrl = 'http://127.0.0.1:4000'

# 1. installed?
foreach ($need in @($swapExe, (Join-Path $root 'bin\llama.cpp-b13083\llama-server.exe'), (Join-Path $root 'litellm-venv\Scripts\litellm.exe'), (Join-Path $root 'models\qwen4\Qwen4-35B-A3B-UD-Q4_K_M-00001-of-00002.gguf'))) {
  if (-not (Test-Path $need)) { throw "Missing $need. Run scripts\install.ps1 first." }
}
if (-not (Get-LocalAiSecret)) { throw 'No router key yet. Run scripts\init-secrets.ps1 first.' }
$key = Get-LocalAiRouterKey
$auth = @{ 'x-litellm-api-key' = "Bearer $key" }

# the owner's agent sandbox, after the stack; its output lines go through, a failure becomes one line
function Start-Agent {
  if ($NoSandbox) { return }
  $why = Start-DockerEngine
  if ($why) { "Agent sandbox not started: $why. The coding clients work without it."; return }
  try { & "$PSScriptRoot\sandbox.ps1" ensure -User owner }
  catch { "Agent sandbox not started: $($_.Exception.Message.TrimEnd('.')). The coding clients work without it." }
}

# 2. already up? (no duplicates)
$swapUp = Test-Http "$swapUrl/health"
$routerUp = Test-Http "$routerUrl/health/liveliness"
if ($swapUp -and $routerUp) {
  "Stack is already running (llama-swap $swapUrl, router $routerUrl). Nothing started."
  Start-Agent
  return
}
# llama-swap gives each model its own llama-server port from startPort; with one model (local-coder) that is 10001
if ($swapUp -or $routerUp -or (Get-Listener 8080) -or (Get-Listener 4000) -or (Get-Listener 10001)) {
  throw 'The stack is only partly running or a port is taken. Run scripts\ai-down.ps1, then start again.'
}

# 3. guard: do not start on top of a game or other heavy GPU work
$free = Get-VramFreeMiB
if (-not $Force) {
  $games = if ($GamePathPattern) { Find-GameProcesses $GamePathPattern } else { Find-GameProcesses }
  $why = @()
  if ($games) { $why += "game process running: $($games -join ', ')" }
  if ($free -lt $MinFreeVramMiB) { $why += "only $free MiB of VRAM free, the model needs about $ModelMinFreeVramMiB MiB" }
  if ($why) { throw ("Not starting: " + ($why -join '; ') + ". Close the game or free the GPU, then try again (at the PC, -Force starts anyway).") }
}
# between the two thresholds the model still loads, but part of it spills into system memory and runs slowly
if ($free -lt $ModelMinFreeVramMiB) {
  Write-Warning "Only $free MiB of VRAM free: local-coder needs about $ModelMinFreeVramMiB MiB and will run slowly. Free GPU memory before using it."
}

# 4. start
$baseline = Get-VramUsedMiB
New-Item -ItemType Directory -Force (Join-Path $root 'logs'), (Join-Path $root 'run') | Out-Null
$env:LOCAL_AI_ROOT = $root
$env:LOCAL_AI_REPO = $repo   # config\llama-swap.yaml reads chat templates from the repo's config folder
try {
  Start-Detached $swapExe @('-config', (Join-Path $repo 'config\llama-swap.yaml'), '-listen', '127.0.0.1:8080') `
    (Join-Path $root 'logs\llama-swap.out.log') (Join-Path $root 'logs\llama-swap.err.log') | Out-Null
  for ($i = 0; $i -lt 60 -and -not (Test-Http "$swapUrl/health"); $i++) { Start-Sleep 1 }
  if (-not (Test-Http "$swapUrl/health")) { throw "llama-swap did not become healthy; see $root\logs\llama-swap.err.log" }
  & "$PSScriptRoot\start-litellm.ps1" -Root $root | Out-Null
  if (-not (Test-Http "$routerUrl/v1/models" $auth 10)) { throw 'Router is up but rejects the stored key on /v1/models.' }
} catch {
  Write-Warning "Start failed: $($_.Exception.Message) - cleaning up."
  & "$PSScriptRoot\ai-down.ps1" -NoSandbox | Out-Null   # a sandbox that was already running is not ours to stop
  throw
}

# 5. tailnet: the "/" route of port 4000 in HTTP mode, so tailscale serve tells the router who is calling
# (TASK-022, TASK-023). Other routes on the port (the control service) are not ours to touch.
$tailnet = ''
if (-not $NoTailnet) {
  $ts = Get-TailscaleExe
  if ((Test-Path $ts) -and ((Invoke-Quiet $ts @('status')) -notmatch 'Logged out|stopped')) {
    if ((Get-Serve4000).Mode -eq 'tcp') { Invoke-Quiet $ts @('serve', '--tcp=4000', 'off') | Out-Null }   # TCP and HTTP cannot share the port
    Invoke-Quiet $ts @('serve', '--bg', '--http', '4000', 'http://127.0.0.1:4000') | Out-Null
    $tailnet = "tailnet http://$(Get-TailnetName):4000"
  } else { Write-Warning 'Tailscale is not signed in; the router is not published on the tailnet.' }
}

# 6. optional warm-up
if ($Warm) {
  $w = [Diagnostics.Stopwatch]::StartNew()
  $b = @{ model = 'local-coder'; max_tokens = 5; messages = @(@{ role = 'user'; content = 'hi' }) } | ConvertTo-Json -Depth 5
  Invoke-RestMethod "$routerUrl/v1/chat/completions" -Method Post -ContentType 'application/json' -Headers $auth -Body $b -TimeoutSec 300 | Out-Null
  "Model loaded in $([math]::Round($w.Elapsed.TotalSeconds, 1)) s."
}

@{ startedAt = (Get-Date).ToString('o'); vramBaselineMiB = $baseline; llamaSwapPid = (Get-Listener 8080).Pid } | ConvertTo-Json | Set-Content (Get-StateFile $root)
"Stack healthy in $([math]::Round($clock.Elapsed.TotalSeconds, 1)) s: llama-swap $swapUrl, router $routerUrl$(if ($tailnet) { ", $tailnet" }). The model loads on the first request$(if ($Warm) { ' (already loaded)' })."
Start-Agent
"Use: scripts\opencode-local.ps1 (local models), scripts\claude-local.ps1 (Claude models)   Stop: scripts\ai-down.ps1"

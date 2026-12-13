# One user's agent sandbox (TASK-041, TASK-042, decision-010/011/015): an OpenClaw container from the repo's image,
# with a named volume for its home folder (browser profile, files, OpenClaw state), on an internal Docker network
# of its own with no route out. Its gate (sandbox/gate) is the only way out: the web proxy, the router pass, and the
# Control UI port, published on the host's loopback only; tailscale serve puts that on the tailnet over HTTPS.
# Secrets come from Credential Manager and reach the containers as environment variables or files in their own
# volumes, never on a command line; the router knows the sandbox's key only by its hash.
#
# Google (decision-016/017, TASK-046), for a user who has connected it (scripts\google-connect.ps1): two more
# containers on the sandbox network, and the sandbox runs config\openclaw.google.json5.
#   relay  openclaw-<user>-google: the only holder of the user's Google token. On the default bridge for its approval
#          page (127.0.0.1:-ApprovalsPort, and the tailnet on -ApprovalsTailnetPort) and, as "google", on the sandbox
#          network (its proxy, :8080). It holds risky calls until the user approves them on that page.
#   gws    openclaw-<user>-gws: workspace-mcp, the agent's Google tools, on the sandbox network only, with a placeholder
#          sign-in; its Google calls go to the relay, which ends their TLS with a per-user CA only this container trusts.
#
# Search (TASK-058), for every user: openclaw-<user>-searxng, SearXNG on the sandbox network only, as "searxng" (:8080,
# OpenClaw's web_search); its engine requests go out through the gate. Read-only, nothing kept between starts.
# Wikipedia, Wikidata and OpenStreetMap need a contact for their User-Agent policy: the first line of
# <root>\searxng-contact.txt (an email or a URL), outside the repo; without it SearXNG leaves those three engines off.
#
#   scripts\sandbox.ps1 build                  build the images (local-ai/sandbox, -gate, google-relay, workspace-mcp, searxng)
#   scripts\sandbox.ps1 start  [-User owner]   (re)create and start the containers; the home volume is kept
#   scripts\sandbox.ps1 ensure [-User owner]   start them unless the gateway already answers (ai-up.ps1, TASK-059): an
#                                              open chat is not cut
#   scripts\sandbox.ps1 stop   [-User owner]   stop them and take the sandbox and approval page off the tailnet
#   scripts\sandbox.ps1 reset  [-User owner]   remove them and delete the volumes: logins, files and history are gone
#                                              (the Google sign-in stays in Credential Manager)
#   scripts\sandbox.ps1 status [-User owner]
#   scripts\sandbox.ps1 token  [-User owner]   copy the Control UI token to the clipboard (cleared after 60 s)
#   scripts\sandbox.ps1 revoke [-User owner]   the router stops taking this sandbox's key now; start issues a new one
#
# Needs Docker Desktop running; the router (scripts\ai-up.ps1) when the agent works.
param(
  [Parameter(Mandatory, Position = 0)][ValidateSet('build', 'start', 'ensure', 'stop', 'reset', 'status', 'token', 'revoke')][string]$Action,
  [ValidatePattern('^[a-z][a-z0-9-]{0,30}$')][string]$User = 'owner',
  [int]$Port = 18789,            # host loopback port of this user's gateway
  [int]$TailnetPort = 8443,      # HTTPS port on the tailnet
  [int]$ApprovalsPort = 18790,   # host loopback port of this user's Google approval page
  [int]$ApprovalsTailnetPort = 8445,
  [string]$Memory = '4g',
  # more containers on the sandbox network the gate lets the sandbox reach, "<host>:<port>" (the Google ones are added
  # by themselves)
  [ValidatePattern('^[a-z0-9][a-z0-9.-]*:\d+$')][string[]]$Services = @()
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib\secrets.ps1"
. "$PSScriptRoot\lib\stack.ps1"
$repo = Split-Path $PSScriptRoot -Parent
$image = 'local-ai/sandbox'
$gateImage = 'local-ai/sandbox-gate'
$relayImage = 'local-ai/google-relay'
$gwsImage = 'local-ai/workspace-mcp'
$searxImage = 'local-ai/searxng'
$name = "openclaw-$User"
$gate = "openclaw-$User-gate"
$relay = "openclaw-$User-google"
$gws = "openclaw-$User-gws"
$searx = "openclaw-$User-searxng"
$network = "openclaw-$User-net"
$volume = "openclaw-$User-home"
$relayVol = "openclaw-$User-google"
$gwsVol = "openclaw-$User-gws"
$tokenTarget = "local-ai/sandbox-$User-token"
$keyTarget = "local-ai/sandbox-$User-router"
$keysFile = Join-Path (Get-AiRoot) 'sandbox-keys.json'   # read by config\custom_auth.py (LOCAL_AI_SANDBOX_KEYS)
$ts = Get-TailscaleExe
$hardening = @('--security-opt', 'no-new-privileges', '--cap-drop', 'ALL', '--label', "local-ai.user=$User")

function Invoke-Docker([string[]]$Arguments) {
  $out = Invoke-Quiet 'docker' $Arguments
  if ($LASTEXITCODE -ne 0) { throw "docker $($Arguments[0]) failed: $out" }
  $out
}
function Get-State([string]$Container = $name) { (Invoke-Quiet 'docker' @('inspect', '-f', '{{.State.Status}}', $Container)) -replace '\s', '' }
function Test-Image([string]$Image) { (Invoke-Quiet 'docker' @('image', 'inspect', '-f', '{{.Id}}', $Image)).StartsWith('sha256:') }
function New-Secret { $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString('x2') }) -join '' }
function Get-Sha256([string]$Text) { (([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($Text))) | ForEach-Object { $_.ToString('x2') }) -join '' }
# the router's list of sandbox keys, by hash: {"<user>": "<sha256 hex>"}; written whole, then swapped in
function Set-KeyHash([string]$Hash) {
  $keys = [ordered]@{}
  if (Test-Path $keysFile) { (Get-Content $keysFile -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $keys[$_.Name] = $_.Value } }
  if ($Hash) { $keys[$User] = $Hash } else { $keys.Remove($User) }
  $tmp = "$keysFile.tmp"
  [IO.File]::WriteAllText($tmp, (ConvertTo-Json $keys), (New-Object Text.UTF8Encoding $false))
  Move-Item $tmp $keysFile -Force
}
function Test-Tailnet { (Test-Path $ts) -and ((Invoke-Quiet $ts @('status')) -notmatch 'Logged out|stopped') }
# tailscale serve waits forever when HTTPS is not enabled on the tailnet; give up after 15 s and show its message.
function Publish-Tailnet([int]$HttpsPort, [int]$LocalPort) {
  $out = Join-Path $env:TEMP "sandbox-serve-$User-$HttpsPort.txt"
  $p = Start-Process $ts -ArgumentList 'serve', '--bg', "--https=$HttpsPort", "http://127.0.0.1:$LocalPort" -RedirectStandardOutput $out -RedirectStandardError "$out.err" -WindowStyle Hidden -PassThru
  if (-not $p.WaitForExit(15000)) {
    $p | Stop-Process -Force
    Write-Warning "Not published on the tailnet: $((Get-Content $out, "$out.err" -Raw -ErrorAction SilentlyContinue) -join ' ')"
    return $false
  }
  $true
}
function Unpublish-Tailnet {
  if (Test-Tailnet) { foreach ($p in $TailnetPort, $ApprovalsTailnetPort) { Invoke-Quiet $ts @('serve', "--https=$p", 'off') | Out-Null } }
}
function Get-Origin {
  # Invoke-Quiet returns one string: split it, or ^ would only match its first line
  (Invoke-Quiet 'docker' @('inspect', '-f', '{{range .Config.Env}}{{println .}}{{end}}', $name)) -split "`n" | Select-String '^OPENCLAW_PUBLIC_ORIGIN=(.*)' | ForEach-Object { $_.Matches[0].Groups[1].Value.Trim() }
}
function Remove-Container {
  foreach ($c in $name, $searx, $gws, $relay, $gate) { if ((Get-State $c) -match '^(running|exited|created|paused)$') { Invoke-Docker @('rm', '-f', $c) | Out-Null } }
  Unpublish-Tailnet
}
function Remove-Volume([string]$Vol) {
  if ((Invoke-Quiet 'docker' @('volume', 'ls', '-q', '--filter', "name=^$Vol$")) -match $Vol) { Invoke-Docker @('volume', 'rm', $Vol) | Out-Null }
}
# The user's Google sign-in from Credential Manager (scripts\google-connect.ps1), or $null when not connected
function Get-GoogleSignIn {
  $clientJson = Get-LocalAiSecret 'local-ai/google-client'
  $refresh = Get-LocalAiSecret "local-ai/google-$User-refresh"
  $acct = Get-LocalAiSecret "local-ai/google-$User-account"
  if (-not ($clientJson -and $refresh -and $acct)) { return $null }
  @{ Client = ($clientJson | ConvertFrom-Json).installed; Refresh = $refresh; Account = ($acct | ConvertFrom-Json) }
}
# a file into a volume, from stdin (secrets never on a command line), owned by the container user that reads it
function Write-VolumeFile([string]$Volume, [string]$Path, [string]$Content, [int]$Uid) {
  $dir = Split-Path $Path -Parent
  $script = "umask 077; mkdir -p /v/$dir && cat > /v/$Path && chown -R ${Uid}:${Uid} /v"
  $Content | docker run --rm -i --network none --user 0 --mount "type=volume,src=$Volume,dst=/v" --entrypoint sh $gateImage -c $script
  if ($LASTEXITCODE -ne 0) { throw "could not write $Path into $Volume" }
}
# The relay and workspace-mcp, after the gate (the relay reaches Google through it) and before the sandbox
function Start-Google($SignIn, [string]$ApprovalsOrigin) {
  # the relay's certificate for *.googleapis.com and the CA that only workspace-mcp trusts (the CA's key is not kept)
  $certs = Get-Content (Join-Path $repo 'sandbox\google\make-certs.py') -Raw | docker run --rm -i --network none --entrypoint python $gwsImage - | ConvertFrom-Json
  if (-not $certs.ca) { throw 'could not make the Google relay certificates' }
  # rebuilt on every start from Credential Manager: workspace-mcp's volume never holds anything but placeholders
  Remove-Volume $gwsVol
  Write-VolumeFile $relayVol 'relay.json' (@{ client_id = $SignIn.Client.client_id; client_secret = $SignIn.Client.client_secret; refresh_token = $SignIn.Refresh } | ConvertTo-Json -Compress) 1000
  Write-VolumeFile $relayVol 'tls.key' $certs.key 1000
  Write-VolumeFile $relayVol 'tls.crt' $certs.cert 1000
  Write-VolumeFile $gwsVol 'relay-ca.pem' $certs.ca 10001
  Write-VolumeFile $gwsVol 'client_secret.json' (@{ installed = @{ client_id = 'relay-placeholder.apps.googleusercontent.com'; client_secret = 'relay-placeholder'
        auth_uri = 'https://accounts.google.com/o/oauth2/auth'; token_uri = 'https://oauth2.googleapis.com/token'; redirect_uris = @('http://localhost') } } | ConvertTo-Json -Compress -Depth 4) 10001
  Write-VolumeFile $gwsVol "creds/$($SignIn.Account.account).json" (@{
      token = 'relay-placeholder'; refresh_token = 'relay-placeholder'; token_uri = 'https://oauth2.googleapis.com/token'
      client_id = 'relay-placeholder.apps.googleusercontent.com'; client_secret = 'relay-placeholder'
      scopes = @($SignIn.Account.scopes -split ' '); expiry = '2099-01-01T00:00:00'
    } | ConvertTo-Json -Compress) 10001

  # the relay: started on the bridge only, so its approval page binds there before it joins the sandbox network
  $subnet = (Invoke-Docker @('network', 'inspect', '-f', '{{(index .IPAM.Config 0).Subnet}}', $network)).Trim()
  Invoke-Docker (@('run', '-d', '--name', $relay, '--network', 'bridge', '-p', "127.0.0.1:${ApprovalsPort}:8090", '--read-only', '--memory', '128m',
      '--mount', "type=volume,src=$relayVol,dst=/secrets,readonly",
      '-e', "RELAY_SANDBOX_CIDR=$subnet", '-e', "RELAY_APPROVALS_URL=$ApprovalsOrigin/",
      '-e', "RELAY_APPROVALS_ORIGINS=$ApprovalsOrigin,http://127.0.0.1:$ApprovalsPort,http://localhost:$ApprovalsPort",
      '-e', "RELAY_LOGINS=$((Get-AllowedLogins (Get-AiRoot)) -join ',')", '--label', 'local-ai.google=relay') + $hardening + @($relayImage)) | Out-Null
  $ok = $false
  for ($i = 0; $i -lt 20 -and -not $ok; $i++) { Start-Sleep -Milliseconds 500; $ok = Test-Http "http://127.0.0.1:$ApprovalsPort/" }
  if (-not $ok) { throw "Google relay not answering: docker logs $relay" }
  Invoke-Docker @('network', 'connect', '--alias', 'google', $network, $relay) | Out-Null

  Invoke-Docker (@('run', '-d', '--name', $gws, '--network', $network, '--network-alias', 'gws', '--read-only', '--tmpfs', '/tmp', '--memory', '1g',
      '--mount', "type=volume,src=$gwsVol,dst=/data", '-e', "USER_GOOGLE_EMAIL=$($SignIn.Account.account)", '--label', 'local-ai.google=gws') +
    $hardening + @($gwsImage)) | Out-Null
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker Desktop is not installed (README, Requirements).' }
if ((Invoke-Quiet 'docker' @('info', '--format', '{{.OSType}}')) -notmatch 'linux') { throw 'Docker Desktop is not running (or not in Linux containers mode).' }

if ($Action -eq 'ensure') {
  if ((Get-State) -eq 'running' -and (Test-Http "http://127.0.0.1:$Port/readyz")) {
    "Sandbox $name is already up: $(Get-Origin) (token: scripts\sandbox.ps1 token -User $User)."
    return
  }
  $Action = 'start'
}

switch ($Action) {
  'build' {
    $w = [Diagnostics.Stopwatch]::StartNew()
    Invoke-Docker @('build', '-q', '-t', $image, '-f', (Join-Path $repo 'sandbox\Dockerfile'), $repo) | Out-Null
    Invoke-Docker @('build', '-q', '-t', $gateImage, (Join-Path $repo 'sandbox\gate')) | Out-Null
    Invoke-Docker @('build', '-q', '-t', $relayImage, (Join-Path $repo 'sandbox\google\relay')) | Out-Null
    Invoke-Docker @('build', '-q', '-t', $gwsImage, (Join-Path $repo 'sandbox\google\workspace-mcp')) | Out-Null
    Invoke-Docker @('build', '-q', '-t', $searxImage, (Join-Path $repo 'sandbox\searxng')) | Out-Null
    "Built $image, $gateImage, $relayImage, $gwsImage and $searxImage in $([math]::Round($w.Elapsed.TotalSeconds)) s."
  }
  'start' {
    $google = Get-GoogleSignIn
    $images = @($image, $gateImage, $searxImage) + $(if ($google) { @($relayImage, $gwsImage) } else { @() })
    foreach ($i in $images) { if (-not (Test-Image $i)) { throw "No image $i yet: scripts\sandbox.ps1 build" } }
    if (-not (Get-LocalAiSecret $tokenTarget)) { Set-LocalAiSecret (New-Secret) $tokenTarget }
    if (-not (Get-LocalAiSecret $keyTarget)) { Set-LocalAiSecret (New-Secret) $keyTarget }
    Set-KeyHash (Get-Sha256 (Get-LocalAiSecret $keyTarget))   # the router reads the file again when it changes
    $tailnet = Test-Tailnet
    $origin = if ($tailnet) { "https://$(Get-TailnetName):$TailnetPort" } else { "http://127.0.0.1:$Port" }
    $approvals = if ($tailnet) { "https://$(Get-TailnetName):$ApprovalsTailnetPort" } else { "http://127.0.0.1:$ApprovalsPort" }
    Remove-Container   # recreated each time, so new secrets and images take effect; the volumes keep the state
    Invoke-Quiet 'docker' @('network', 'inspect', $network) | Out-Null
    if ($LASTEXITCODE -ne 0) {
      Invoke-Docker @('network', 'create', '--internal', '--label', "local-ai.user=$User", $network) | Out-Null
    }
    $services = @($Services) + @('searxng:8080') + $(if ($google) { @('google:8080', 'gws:8000') } else { @() })
    # The gate: on the default bridge (the internet, the host) and, as "gate", on the sandbox network
    Invoke-Docker (@('run', '-d', '--name', $gate, '--network', 'bridge', '-p', "127.0.0.1:${Port}:18789",
        '-e', "GATE_FORWARDS=18789=${name}:18789", '-e', "GATE_SERVICES=$($services -join ',')", '--read-only', '--memory', '128m', '--label', 'local-ai.gate=1') + $hardening + @($gateImage)) | Out-Null
    Invoke-Docker @('network', 'connect', '--alias', 'gate', $network, $gate) | Out-Null
    if ($google) { Start-Google $google $approvals }
    # SearXNG: on the sandbox network only; the gate is its way out (sandbox\searxng\settings.yml). The image's VOLUME
    # folders get tmpfs, so nothing is written to the image or left in anonymous volumes. A new secret on every start.
    $env:SEARXNG_SECRET = New-Secret
    $contactFile = Join-Path (Get-AiRoot) 'searxng-contact.txt'
    $contact = if (Test-Path $contactFile) { (Get-Content $contactFile -TotalCount 1).Trim() } else { '' }
    if ($contact -match '^[^@\s]+@[^@\s]+$') { $contact = "mailto:$contact" }
    $env:SEARXNG_CONTACT_URL = $contact
    try {
      Invoke-Docker (@('run', '-d', '--name', $searx, '--network', $network, '--network-alias', 'searxng', '--read-only', '--memory', '512m',
          '--tmpfs', '/tmp', '--tmpfs', '/etc/searxng:uid=977,gid=977', '--tmpfs', '/var/cache/searxng:uid=977,gid=977',
          '-e', 'SEARXNG_SECRET', '-e', 'SEARXNG_CONTACT_URL', '--label', 'local-ai.search=searxng') + $hardening + @($searxImage)) | Out-Null
    } finally { Remove-Item Env:SEARXNG_SECRET, Env:SEARXNG_CONTACT_URL -ErrorAction SilentlyContinue }
    # tailscale serve's traffic reaches the gateway from the gate's address on the sandbox network, and the gate is
    # the sandbox's DNS (placeholder answers only)
    $nets = Invoke-Docker @('inspect', '-f', '{{json .NetworkSettings.Networks}}', $gate) | ConvertFrom-Json
    # docker run -e NAME (no value) copies the value from this process, so no secret appears in a command line
    $env:OPENCLAW_GATEWAY_TOKEN = Get-LocalAiSecret $tokenTarget
    $env:LOCAL_AI_SANDBOX_KEY = Get-LocalAiSecret $keyTarget
    $env:OPENCLAW_PUBLIC_ORIGIN = $origin
    $env:OPENCLAW_TRUSTED_PROXY = $nets.$network.IPAddress
    $config = if ($google) { @('-e', 'OPENCLAW_CONFIG_PATH=/etc/openclaw/openclaw.google.json5') } else { @() }
    try {
      Invoke-Docker (@(
        'run', '-d', '--name', $name, '--hostname', 'sandbox', '--network', $network, '--dns', $nets.$network.IPAddress,
        '--mount', "type=volume,src=$volume,dst=/home/node",
        '--memory', $Memory, '--shm-size', '1g',
        '-e', 'OPENCLAW_GATEWAY_TOKEN', '-e', 'LOCAL_AI_SANDBOX_KEY', '-e', 'OPENCLAW_PUBLIC_ORIGIN', '-e', 'OPENCLAW_TRUSTED_PROXY', '-e', 'TZ=Europe/Rome') + $config + @(
        '--label', 'local-ai.sandbox=1') + $hardening + @($image)) | Out-Null
    } finally { Remove-Item Env:OPENCLAW_GATEWAY_TOKEN, Env:LOCAL_AI_SANDBOX_KEY, Env:OPENCLAW_PUBLIC_ORIGIN, Env:OPENCLAW_TRUSTED_PROXY -ErrorAction SilentlyContinue }
    $ok = $false
    for ($i = 0; $i -lt 60 -and -not $ok; $i++) { Start-Sleep 1; $ok = Test-Http "http://127.0.0.1:$Port/readyz" }
    if (-not $ok) { throw "Gateway not ready after 60 s: docker logs $name; docker logs $gate" }
    if ($tailnet -and -not (Publish-Tailnet $TailnetPort $Port)) { $origin = "http://127.0.0.1:$Port (on this PC only)" }
    "Sandbox $name is up: $origin (token: scripts\sandbox.ps1 token -User $User)."
    if ($google) {
      if ($tailnet -and -not (Publish-Tailnet $ApprovalsTailnetPort $ApprovalsPort)) { $approvals = "http://127.0.0.1:$ApprovalsPort (on this PC only)" }
      "Google tools for $($google.Account.account); approvals at $approvals (and http://127.0.0.1:$ApprovalsPort on this PC)."
    } else { "No Google tools: $User has not connected Google (scripts\google-connect.ps1 -User $User)." }
  }
  'stop' {
    Unpublish-Tailnet
    if ((Get-State) -eq 'running') { Invoke-Docker @('stop', $name) | Out-Null; "Stopped $name; its volume $volume is kept." } else { "$name is not running." }
    foreach ($c in $searx, $gws, $relay, $gate) { if ((Get-State $c) -eq 'running') { Invoke-Docker @('stop', $c) | Out-Null } }
  }
  'reset' {
    Remove-Container
    foreach ($v in $volume, $gwsVol, $relayVol) { Remove-Volume $v }
    "Reset $name`: containers and volumes deleted (the network, the router key and the Google sign-in are kept)."
  }
  'status' {
    $state = Get-State
    if (-not $state -or $state -match 'Error') { "$name does not exist." } else {
      $origin = Get-Origin
      "$name`: $state, $origin, volume $volume, image $((Invoke-Quiet 'docker' @('inspect', '-f', '{{.Image}}', $name)).Substring(7, 12)); gate $gate`: $(Get-State $gate); search $searx`: $(if (($q = Get-State $searx) -match '^[a-z]+$') { $q } else { 'not created' })"
      $r = Get-State $relay; $g = Get-State $gws
      if ($r -match '^[a-z]+$' -or $g -match '^[a-z]+$') { "Google: relay $relay`: $r, approvals http://127.0.0.1:$ApprovalsPort; workspace-mcp $gws`: $g" }
      elseif (Get-GoogleSignIn) { "Google: connected, containers not created (scripts\sandbox.ps1 start -User $User)." }
      else { 'Google: not connected (scripts\google-connect.ps1).' }
    }
  }
  'token' {
    $t = Get-LocalAiSecret $tokenTarget
    if (-not $t) { throw "No token for $User yet: scripts\sandbox.ps1 start -User $User" }
    Set-Clipboard -Value $t
    'Token copied. Paste it in the Control UI now; the clipboard is cleared in 60 s.'
    Start-Sleep 60
    if ((Get-Clipboard -Raw).Trim() -eq $t) { Set-Clipboard -Value ' ' }
    'Clipboard cleared.'
  }
  'revoke' {
    Set-KeyHash $null
    Remove-LocalAiSecret $keyTarget
    "The router no longer takes $User's sandbox key; other sandboxes and clients are untouched. scripts\sandbox.ps1 start -User $User issues a new one."
  }
}

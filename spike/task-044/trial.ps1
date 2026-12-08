# TASK-044 trial: workspace-mcp (decision-016) behind the user's Google relay, which holds risky actions until the user
# approves them on a page outside the sandbox.
#   relay  openclaw-<user>-google: on the default bridge (approval page, published on 127.0.0.1:18790 and the tailnet at
#          https://<pc>.<tailnet>.ts.net:8445) and, as "google", on the sandbox network (its proxy, :8080)
#   gws    openclaw-<user>-gws: workspace-mcp on the sandbox network only, with a placeholder sign-in; its Google calls go
#          to the relay (HTTPS_PROXY), which ends their TLS with a per-user CA that only this container trusts
# The account must be signed in first: spike\task-043\google-consent.ps1.
#
#   spike\task-044\trial.ps1 [-User owner]          set up and start
#   spike\task-044\trial.ps1 [-User owner] -Stop    remove the trial containers and restart the sandbox plain
param(
  [ValidatePattern('^[a-z][a-z0-9-]{0,30}$')][string]$User = 'owner',
  [int]$ApprovalsPort = 18790,      # PC loopback
  [int]$ApprovalsTailnetPort = 8445,
  [switch]$Stop
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\..\scripts\lib\secrets.ps1"
. "$PSScriptRoot\..\..\scripts\lib\stack.ps1"
$repo = Resolve-Path "$PSScriptRoot\..\.."
$name = "openclaw-$User"
$network = "openclaw-$User-net"
$relay = "openclaw-$User-google"; $relayVol = "openclaw-$User-google"
$gws = "openclaw-$User-gws"; $gwsVol = "openclaw-$User-gws"
$gwsImage = 'local-ai/workspace-mcp:2.2.0'
# TASK-045: the extended tier plus create_sheet (adding a tab; B4). The complete tier's other tools stay off to keep the
# local model's tool list short; risky calls are held by the relay whatever tools are on (decision-017).
$gwsExtraTools = @('get_gmail_threads_content_batch', 'batch_modify_gmail_message_labels', 'start_google_auth',
  'get_drive_file_permissions', 'check_drive_file_public_access',
  'insert_doc_image', 'update_doc_headers_footers', 'batch_update_doc', 'inspect_doc_structure', 'create_table_with_data', 'debug_table_structure', 'manage_doc_tab',
  'manage_sheet_tab', 'append_table_rows', 'resize_sheet_dimensions', 'move_sheet_rows', 'list_spreadsheet_comments', 'manage_spreadsheet_comment',
  'manage_conditional_formatting', 'manage_named_range')
$ts = Get-TailscaleExe
$hardening = @('--security-opt', 'no-new-privileges', '--cap-drop', 'ALL', '--label', "local-ai.user=$User", '--label', 'local-ai.trial=task-044')

function Invoke-Docker([string[]]$Arguments) {
  $out = Invoke-Quiet 'docker' $Arguments
  if ($LASTEXITCODE -ne 0) { throw "docker $($Arguments[0]) failed: $out" }
  $out
}
function Test-Tailnet { (Test-Path $ts) -and ((Invoke-Quiet $ts @('status')) -notmatch 'Logged out|stopped') }
function Remove-Trial {
  foreach ($c in $relay, $gws) { Invoke-Quiet 'docker' @('rm', '-f', $c) | Out-Null }
  if (Test-Tailnet) { Invoke-Quiet $ts @('serve', "--https=$ApprovalsTailnetPort", 'off') | Out-Null }
}
# a file into a volume, from stdin (secrets never on a command line), owned by the container user that reads it
function Write-VolumeFile([string]$Volume, [string]$Path, [string]$Content, [int]$Uid) {
  $dir = Split-Path $Path -Parent
  $script = "umask 077; mkdir -p /v/$dir && cat > /v/$Path && chown -R ${Uid}:${Uid} /v"
  $Content | docker run --rm -i --network none --user 0 --mount "type=volume,src=$Volume,dst=/v" --entrypoint sh local-ai/sandbox-gate -c $script
  if ($LASTEXITCODE -ne 0) { throw "could not write $Path into $Volume" }
}

if ($Stop) {
  Remove-Trial
  & "$repo\scripts\sandbox.ps1" start -User $User
  "Trial stopped; $name runs its image's own config again."
  return
}

$clientJson = Get-LocalAiSecret 'local-ai/google-client'
$refresh = Get-LocalAiSecret "local-ai/google-$User-refresh"
$acct = Get-LocalAiSecret "local-ai/google-$User-account"
if (-not ($clientJson -and $refresh -and $acct)) { throw "No Google sign-in for $User yet: spike\task-043\google-consent.ps1 -User $User" }
$client = ($clientJson | ConvertFrom-Json).installed
$acct = $acct | ConvertFrom-Json

& "$repo\scripts\sandbox.ps1" build
Invoke-Docker @('build', '-q', '-t', $gwsImage, (Join-Path $repo 'spike\task-043\workspace-mcp')) | Out-Null
Remove-Trial
# workspace-mcp's volume from TASK-043 held the real sign-in: start it empty
Invoke-Quiet 'docker' @('volume', 'rm', $gwsVol) | Out-Null
& "$repo\scripts\sandbox.ps1" start -User $User -Services 'google:8080', 'gws:8000'

# the relay's certificate for *.googleapis.com and the CA that only workspace-mcp trusts (its key is not kept)
$certs = Get-Content (Join-Path $repo 'spike\task-044\make-certs.py') -Raw | docker run --rm -i --network none --entrypoint python $gwsImage - | ConvertFrom-Json
if (-not $certs.ca) { throw 'could not make the relay certificates' }
Write-VolumeFile $relayVol 'relay.json' (@{ client_id = $client.client_id; client_secret = $client.client_secret; refresh_token = $refresh } | ConvertTo-Json -Compress) 1000
Write-VolumeFile $relayVol 'tls.key' $certs.key 1000
Write-VolumeFile $relayVol 'tls.crt' $certs.cert 1000
# workspace-mcp: placeholders only. The relay answers its token refreshes and puts the real token on each call.
Write-VolumeFile $gwsVol 'relay-ca.pem' $certs.ca 10001
Write-VolumeFile $gwsVol 'client_secret.json' (@{ installed = @{ client_id = 'relay-placeholder.apps.googleusercontent.com'; client_secret = 'relay-placeholder'
      auth_uri = 'https://accounts.google.com/o/oauth2/auth'; token_uri = 'https://oauth2.googleapis.com/token'; redirect_uris = @('http://localhost') } } | ConvertTo-Json -Compress -Depth 4) 10001
Write-VolumeFile $gwsVol "creds/$($acct.account).json" (@{
    token = 'relay-placeholder'; refresh_token = 'relay-placeholder'; token_uri = 'https://oauth2.googleapis.com/token'
    client_id = 'relay-placeholder.apps.googleusercontent.com'; client_secret = 'relay-placeholder'
    scopes = @($acct.scopes -split ' '); expiry = '2099-01-01T00:00:00'
  } | ConvertTo-Json -Compress) 10001

# the relay: started on the bridge only, so its approval page binds there before it joins the sandbox network
$subnet = (Invoke-Docker @('network', 'inspect', '-f', '{{(index .IPAM.Config 0).Subnet}}', $network)).Trim()
$origin = if (Test-Tailnet) { "https://$(Get-TailnetName):$ApprovalsTailnetPort" } else { "http://127.0.0.1:$ApprovalsPort" }
$relayDir = Join-Path $repo 'spike\task-044\relay'
Invoke-Docker (@('run', '-d', '--name', $relay, '--network', 'bridge', '-p', "127.0.0.1:${ApprovalsPort}:8090", '--read-only', '--memory', '128m',
    '--mount', "type=bind,src=$relayDir\relay.ts,dst=/relay/relay.ts,readonly",
    '--mount', "type=bind,src=$relayDir\rules.ts,dst=/relay/rules.ts,readonly",
    '--mount', "type=volume,src=$relayVol,dst=/secrets,readonly",
    '-e', "RELAY_SANDBOX_CIDR=$subnet", '-e', "RELAY_APPROVALS_URL=$origin/",
    '-e', "RELAY_APPROVALS_ORIGINS=$origin,http://127.0.0.1:$ApprovalsPort,http://localhost:$ApprovalsPort",
    '-e', "RELAY_LOGINS=$((Get-AllowedLogins (Get-AiRoot)) -join ',')") + $hardening + @('local-ai/sandbox-gate', 'node', '/relay/relay.ts')) | Out-Null
Start-Sleep 2
Invoke-Docker @('network', 'connect', '--alias', 'google', $network, $relay) | Out-Null

Invoke-Docker (@('run', '-d', '--name', $gws, '--network', $network, '--network-alias', 'gws', '--read-only', '--tmpfs', '/tmp', '--memory', '1g',
    '--mount', "type=volume,src=$gwsVol,dst=/data", '-e', "USER_GOOGLE_EMAIL=$($acct.account)",
    '-e', 'HTTPS_PROXY=http://google:8080', '-e', 'https_proxy=http://google:8080', '-e', 'HTTP_PROXY=http://google:8080', '-e', 'http_proxy=http://google:8080',
    '-e', 'SSL_CERT_FILE=/data/relay-ca.pem', '-e', 'REQUESTS_CA_BUNDLE=/data/relay-ca.pem', '-e', 'HTTPLIB2_CA_CERTS=/data/relay-ca.pem', '-e', 'CURL_CA_BUNDLE=/data/relay-ca.pem') +
  $hardening + @($gwsImage, 'workspace-mcp', '--single-user', '--transport', 'streamable-http', '--tool-tier', 'complete', '--tools', 'gmail', 'calendar', 'drive', 'docs', 'sheets',
    '--disabled-tools') + $gwsExtraTools) | Out-Null

# the trial config and the browser guard plugin into the sandbox, read-only to the agent
Invoke-Docker @('cp', (Join-Path $repo 'spike\task-044\openclaw.trial.json5'), "${name}:/etc/openclaw/openclaw.json5") | Out-Null
Invoke-Docker @('exec', '-u', '0', $name, 'mkdir', '-p', '/etc/openclaw/plugins/local-ai-guard') | Out-Null
foreach ($f in 'openclaw.plugin.json', 'package.json', 'guard.ts', 'guard-rules.ts') {
  Invoke-Docker @('cp', (Join-Path $repo "spike\task-044\guard\$f"), "${name}:/etc/openclaw/plugins/local-ai-guard/$f") | Out-Null
}
Invoke-Docker @('exec', '-u', '0', $name, 'sh', '-c', 'chmod 0444 /etc/openclaw/openclaw.json5 /etc/openclaw/plugins/local-ai-guard/* && chmod 0555 /etc/openclaw/plugins /etc/openclaw/plugins/local-ai-guard') | Out-Null
Invoke-Docker @('restart', $name) | Out-Null
$ok = $false
for ($i = 0; $i -lt 90 -and -not $ok; $i++) { Start-Sleep 1; $ok = Test-Http "http://127.0.0.1:18789/readyz" }
if (-not $ok) { throw "Gateway not ready after 90 s: docker logs $name" }

if (Test-Tailnet) {
  $p = Start-Process $ts -ArgumentList 'serve', '--bg', "--https=$ApprovalsTailnetPort", "http://127.0.0.1:$ApprovalsPort" -WindowStyle Hidden -PassThru
  if (-not $p.WaitForExit(15000)) { $p | Stop-Process -Force; Write-Warning 'Approval page not published on the tailnet.' }
}
"Trial up for $($acct.account): approvals at $origin/ (and http://127.0.0.1:$ApprovalsPort/ on this PC). Logs: docker logs $relay; docker logs $gws"

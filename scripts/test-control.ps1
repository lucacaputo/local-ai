# Checks who the control service lets in (TASK-031, TASK-060): the command-line routes and the launch page, asked
# directly on 127.0.0.1:4100 with the headers tailscale serve would add. Programs on the PC can set those headers
# themselves (accepted in TASK-022), which is what lets this script play both the owner and a stranger. Changes nothing:
# every POST here is one the service must refuse.
#
#   scripts\test-control.ps1
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib\stack.ps1"
$base = 'http://127.0.0.1:4100'
$login = @(Get-AllowedLogins (Get-AiRoot))[0]
$name = Get-TailnetName
if (-not $login) { throw 'No allowed login: is Tailscale signed in?' }
if (-not $name) { throw 'No tailnet name: is Tailscale signed in?' }
if (-not (Test-Http "$base/health")) { throw 'The control service is not running: scripts\start-control.ps1' }
$origin = "http://${name}:4000"
$failed = 0

function Ask([string]$Method, [string]$Path, [hashtable]$Headers, [string]$Body) {
  $req = [Net.HttpWebRequest]::Create("$base$Path")
  $req.Method = $Method; $req.AllowAutoRedirect = $false; $req.Timeout = 60000
  foreach ($k in $Headers.Keys) { $req.Headers.Add($k, $Headers[$k]) }
  if ($Body) {
    $req.ContentType = 'application/x-www-form-urlencoded'
    $bytes = [Text.Encoding]::ASCII.GetBytes($Body); $req.ContentLength = $bytes.Length
    $s = $req.GetRequestStream(); $s.Write($bytes, 0, $bytes.Length); $s.Close()
  } elseif ($Method -eq 'POST') { $req.ContentLength = 0 }
  try { $r = $req.GetResponse() } catch [Net.WebException] { $r = $_.Exception.Response }
  $text = (New-Object IO.StreamReader $r.GetResponseStream()).ReadToEnd()
  $code = [int]$r.StatusCode; $r.Close()
  [pscustomobject]@{ Code = $code; Text = $text }
}
function Check([string]$What, $Got, [int]$Want) {
  $ok = $Got.Code -eq $Want
  if (-not $ok) { $script:failed++ }
  '{0,-4} {1,-58} {2} (want {3})' -f $(if ($ok) { 'ok' } else { 'FAIL' }), $What, $Got.Code, $Want
}

$owner = @{ 'Tailscale-User-Login' = $login }
$page = Ask 'GET' '/launch/' $owner
Check 'launch page, owner login' $page 200
$token = [regex]::Match($page.Text, 'name="t" value="([^"]+)"').Groups[1].Value
if (-not $token) { $failed++; 'FAIL the page has no form token' }
Check 'launch page, no login' (Ask 'GET' '/launch/' @{}) 403
Check 'launch page, a login not on the allowlist' (Ask 'GET' '/launch/' @{ 'Tailscale-User-Login' = 'stranger@example.com' }) 403
$form = "t=$token"
Check 'stop, from another site (Origin)' (Ask 'POST' '/launch/down' ($owner + @{ Origin = 'https://evil.example'; 'Sec-Fetch-Site' = 'cross-site' }) $form) 403
Check 'stop, right Origin but Sec-Fetch-Site cross-site' (Ask 'POST' '/launch/down' ($owner + @{ Origin = $origin; 'Sec-Fetch-Site' = 'cross-site' }) $form) 403
Check 'stop, Origin null' (Ask 'POST' '/launch/down' ($owner + @{ Origin = 'null' }) $form) 403
Check 'stop, no Origin' (Ask 'POST' '/launch/down' $owner $form) 403
Check 'stop, a stale page token' (Ask 'POST' '/launch/down' ($owner + @{ Origin = $origin }) 't=stale') 403
Check 'stop, a login not on the allowlist' (Ask 'POST' '/launch/down' @{ 'Tailscale-User-Login' = 'stranger@example.com'; Origin = $origin } $form) 403
Check 'approve, from another site' (Ask 'POST' '/launch/approve/abcdefgh' ($owner + @{ Origin = 'https://evil.example' }) $form) 403
Check 'stop by GET' (Ask 'GET' '/launch/down' $owner) 404
$open = Ask 'GET' '/launch/open' $owner
Check 'open link, owner login (to the Control UI or the page)' $open 303
Check 'open link, a login not on the allowlist' (Ask 'GET' '/launch/open' @{ 'Tailscale-User-Login' = 'stranger@example.com' }) 403
Check 'open link, no login' (Ask 'GET' '/launch/open' @{}) 403
Check 'CLI status, owner login' (Ask 'GET' '/status' $owner) 200
Check 'CLI status from a browser (Origin)' (Ask 'GET' '/status' ($owner + @{ Origin = $origin })) 401
Check 'CLI stop from a browser (Sec-Fetch-Site)' (Ask 'POST' '/down' ($owner + @{ 'Sec-Fetch-Site' = 'same-origin' })) 401
Check 'CLI stop, a login not on the allowlist' (Ask 'POST' '/down' @{ 'Tailscale-User-Login' = 'stranger@example.com' }) 401

''
if ($failed) { throw "$failed check(s) failed." } else { 'All checks passed.' }

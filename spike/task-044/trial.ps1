# TASK-044's confirmations trial is now the product setup (TASK-046): scripts\sandbox.ps1 start starts a user's Google
# relay (with the approval page) and workspace-mcp when the user has connected Google (scripts\google-connect.ps1), and
# the sandbox image carries the trial's config (config\openclaw.json5, config\openclaw.google.json5) and the browser
# guard (sandbox\guard). The relay and workspace-mcp live in sandbox\google. The trial version is in git history.
param([string]$User = 'owner', [switch]$Stop)
$a = if ($Stop) { 'stop' } else { 'start' }
Write-Warning "spike\task-044\trial.ps1 is retired: running scripts\sandbox.ps1 $a -User $User instead."
& "$PSScriptRoot\..\..\scripts\sandbox.ps1" $a -User $User

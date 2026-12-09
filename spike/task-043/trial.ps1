# TASK-043's Google tools trial is retired (TASK-046). Route (b), workspace-mcp behind the user's relay, is the product
# setup: scripts\google-connect.ps1 connects a user's Google account, scripts\sandbox.ps1 start starts the Google
# containers (sandbox\google). Route (a), gog with relay.ts in this folder, was not chosen (decision-016); its trial
# script is in git history.
Write-Warning 'spike\task-043\trial.ps1 is retired: scripts\google-connect.ps1, then scripts\sandbox.ps1 start.'
exit 1

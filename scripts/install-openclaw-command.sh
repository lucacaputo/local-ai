#!/usr/bin/env bash
# Writes Claude Code's user-level /openclaw command (TASK-061) to ~/.claude/commands/openclaw.md, from
# config/openclaw-command.md with this repo's scripts/openclaw.mjs path filled in. For the Mac (setup-client.sh runs it)
# and WSL; on Windows install.ps1 writes it. Safe to rerun; it overwrites only a file it wrote itself.
# Usage: scripts/install-openclaw-command.sh
set -euo pipefail

repo="$(cd "$(dirname "$0")/.." && pwd)"
dir="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/commands"
file="$dir/openclaw.md"
if [[ -e "$file" ]] && ! grep -q 'local-ai /openclaw' "$file"; then
  echo "Not written: $file exists and is not ours. Move it away, then run this again." >&2
  exit 1
fi
mkdir -p "$dir"
sed "s|{{OPENCLAW_SCRIPT}}|$repo/scripts/openclaw.mjs|" "$repo/config/openclaw-command.md" > "$file"
echo "Claude Code /openclaw command written: $file"
command -v node >/dev/null || echo "Node.js is not on PATH here; /openclaw needs it." >&2

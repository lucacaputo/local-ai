#!/usr/bin/env node
// /openclaw (TASK-061): makes sure the models and the owner's agent are up on the PC, then opens the agent in the
// default browser. Run by the /openclaw command of Claude Code and OpenCode, on the PC (Windows or WSL) and on the
// Mac, always the same way: through the control service on the tailnet, as scripts/mac/ai-remote.sh does, with the
// Tailscale login as identity and no key. It opens the launch page's /launch/open, which forwards the browser to the
// Control UI with the token, so this script never holds the token.
// Router URL: $LOCAL_AI_ROUTER, else ~/.config/local-ai/router-url (setup-client.sh on the Mac), else this PC's
// MagicDNS name from tailscale status.
// Usage: node scripts/openclaw.mjs      Exit status: 0 opened (or link printed), 1 not started, 2 PC not reachable.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const START_WAIT_MS = 100_000;   // under the 2-minute limit both clients put on a shell command
const wsl = process.platform === 'linux' && /microsoft/i.test(readText('/proc/version'));

function readText(f) { try { return readFileSync(f, 'utf8').trim(); } catch { return ''; } }

function routerUrl() {
  if (process.env.LOCAL_AI_ROUTER) return process.env.LOCAL_AI_ROUTER;
  const saved = readText(join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'local-ai', 'router-url'));
  if (saved) return saved;
  const exe = process.platform === 'win32' ? 'C:\\Program Files\\Tailscale\\tailscale.exe'
    : wsl ? '/mnt/c/Program Files/Tailscale/tailscale.exe' : 'tailscale';
  try {
    const name = JSON.parse(execFileSync(exe, ['status', '--json'], { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] })).Self.DNSName.replace(/\.$/, '');
    if (name) return `http://${name}:4000`;
  } catch {}
  return '';
}

// The browser of the person at this machine; false when there is none to use (an SSH session, no desktop).
function openBrowser(url) {
  if (process.env.SSH_CONNECTION && process.platform !== 'win32') return false;
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : wsl ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]]
    : (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) ? ['xdg-open', [url]] : [null, []];
  if (!cmd) return false;
  try { spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); return true; } catch { return false; }
}

async function ask(method, url, ms) {
  const r = await fetch(url, { method, signal: AbortSignal.timeout(ms) });
  let body = {};
  try { body = await r.json(); } catch {}
  return { code: r.status, body };
}

function unreachable(e, host) {
  const code = e?.cause?.code || e?.code || e?.name;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `Cannot resolve ${host}: Tailscale is off on this machine, or the PC's name is wrong (LOCAL_AI_ROUTER or the saved router URL).`;
  if (code === 'ECONNREFUSED') return 'The PC refused the connection: Tailscale is off there, or the control service was never installed (scripts\\install-control.ps1 on the PC).';
  if (code === 'TimeoutError' || code === 'AbortError' || code === 'UND_ERR_CONNECT_TIMEOUT') return 'The PC does not answer: it is asleep or off, or Tailscale is off there.';
  return `Cannot reach the PC: ${e?.cause?.message || e?.message || e}`;
}

const AGENT = {
  'starting': 'the agent is still starting',
  'exited': 'the agent is stopped',
  'not created': 'the agent was never created (scripts\\sandbox.ps1 start on the PC)',
  'docker not running': 'Docker Desktop is not running on the PC',
  'docker not installed': 'Docker Desktop is not installed on the PC',
};

async function main() {
  const router = routerUrl().replace(/\/$/, '');
  if (!router) {
    console.log('No router address: Tailscale is not signed in here, and no router URL is saved (on the Mac: scripts/mac/setup-client.sh).');
    return 2;
  }
  const host = new URL(router).hostname;
  const control = `${router}/control`;
  const page = `${control}/launch/`;
  const open = (url, what) => {
    if (openBrowser(url)) { console.log(`Opened ${what} in your browser.`); return; }
    console.log(`No browser to open here. Open the launch page on a device on your tailnet: ${page}`);
  };

  let st;
  try { st = await ask('GET', `${control}/status`, 20000); } catch (e) { console.log(unreachable(e, host)); return 2; }
  if (st.code === 404) { console.log('The PC does not publish the control service: run scripts\\install-control.ps1 there.'); return 2; }
  if (st.code === 502) { console.log('The PC is on, but its control service is not running: the PC restarts it within 10 minutes, or run scripts\\install-control.ps1 there.'); return 2; }
  if (st.code === 401) { console.log('The PC refused this login: sign this machine in to Tailscale with the PC\'s account, or list its login in D:\\local-ai\\allowed-logins.txt.'); return 1; }
  if (st.code !== 200) { console.log(`Unexpected answer from the PC: HTTP ${st.code}.`); return 1; }

  let s = st.body;
  if (s.stack === 'up' && s.sandbox === 'ready') {
    console.log(`Models and agent already running (${s.control_ui}).`);
    open(`${control}/launch/open`, 'the agent');
    return 0;
  }
  if (s.running) {
    console.log(`The PC is already running ai-${s.running}.`);
    open(page, 'the launch page, which shows the progress');
    return 0;
  }

  console.log('Starting the models and the agent on the PC...');
  let up;
  try { up = await ask('POST', `${control}/up`, START_WAIT_MS); } catch (e) {
    if (e?.name === 'TimeoutError') {
      console.log('Still starting after 100 s (Docker Desktop may be starting).');
      open(page, 'the launch page, which shows the progress and the Open button when ready');
      return 0;
    }
    console.log(unreachable(e, host)); return 2;
  }
  const lines = (up.body.output || []).filter((l) => !l.startsWith('Use: '));
  if (up.code === 409) { console.log('Another start or stop is running on the PC.'); open(page, 'the launch page'); return 0; }
  if (up.code !== 200) {
    console.log('The PC did not start them:');
    for (const l of lines.length ? lines : [up.body.error || `HTTP ${up.code}`]) console.log(`  ${l}`);
    return 1;
  }
  for (const l of lines) console.log(`  ${l}`);
  s = up.body.status || {};
  if (s.sandbox === 'ready') { open(`${control}/launch/open`, 'the agent'); return 0; }
  console.log(`The models are up, but ${AGENT[s.sandbox] || `the agent is ${s.sandbox}`}.`);
  return 1;
}

main().then((code) => process.exit(code), (e) => { console.log(`openclaw: ${e?.message || e}`); process.exit(1); });

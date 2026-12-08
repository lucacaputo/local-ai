// TASK-044: the per-user Google relay with the user's approvals (decision-016, next step). The only holder of the
// user's Google token. Two listeners:
//   proxy (RELAY_PORT, 8080), on every interface, used from the sandbox network:
//     - CONNECT <x>.googleapis.com:443 from workspace-mcp: the relay ends the TLS itself with a certificate from a
//       per-user CA that only workspace-mcp trusts, reads each request, and passes it on to Google with the real token
//     - plain HTTP with X-Forwarded-Host from gog (its relay mode), handled the same way
//   approvals (RELAY_APPROVALS_PORT, 8090), only on the address away from the sandbox network; published on the PC's
//     loopback and the tailnet. Shows held actions, read from the requests themselves, and runs one on Approve.
// Risky calls (rules.ts) are not passed on: they are held, and the caller gets a 403 that says where to approve.
//
// Files (read-only volume): /secrets/relay.json {client_id, client_secret, refresh_token}, /secrets/tls.key, tls.crt
// Env: RELAY_PORT, RELAY_APPROVALS_PORT, RELAY_APPROVALS_URL (what the agent tells the user), RELAY_APPROVALS_ORIGINS
//      (allowed Origin headers, comma list), RELAY_SANDBOX_CIDR (refused on the approvals side), RELAY_LOGINS (allowed
//      Tailscale logins, comma list), RELAY_PROXY (gate:3128), RELAY_HOLD_MINUTES (15)
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import tls from 'node:tls';
import { batchWithToken, classify, describe, settle, title } from './rules.ts';

const env = process.env;
const port = Number(env.RELAY_PORT ?? 8080);
const approvalsPort = Number(env.RELAY_APPROVALS_PORT ?? 8090);
const approvalsUrl = env.RELAY_APPROVALS_URL ?? `http://127.0.0.1:${approvalsPort}/`;
const origins = new Set((env.RELAY_APPROVALS_ORIGINS ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean));
const logins = new Set((env.RELAY_LOGINS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
const holdMs = Number(env.RELAY_HOLD_MINUTES ?? 15) * 60_000;
const [phost, pport] = (env.RELAY_PROXY ?? 'gate:3128').split(':');
const secrets = JSON.parse(fs.readFileSync('/secrets/relay.json', 'utf8')) as { client_id: string; client_secret: string; refresh_token: string };
const tlsCtx = tls.createSecureContext({ key: fs.readFileSync('/secrets/tls.key'), cert: fs.readFileSync('/secrets/tls.crt') });
const say = (o: object) => console.log(JSON.stringify({ t: new Date().toISOString(), ...o }));

const sandboxNet = new net.BlockList();
if (env.RELAY_SANDBOX_CIDR) { const [a, b] = env.RELAY_SANDBOX_CIDR.split('/'); sandboxNet.addSubnet(a, Number(b), 'ipv4'); }
const fromSandbox = (ip: string | undefined) => !!ip && net.isIPv4(ip.replace(/^::ffff:/, '')) && sandboxNet.check(ip.replace(/^::ffff:/, ''), 'ipv4');

// ---- Google, through the gate ----
function viaGate(host: string): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: phost, port: Number(pport), method: 'CONNECT', path: `${host}:443` });
    req.on('connect', (res, sock) => {
      if (res.statusCode !== 200) { sock.destroy(); reject(new Error(`gate refused ${host}: ${res.statusCode}`)); return; }
      const t = tls.connect({ socket: sock, servername: host }, () => resolve(t));
      t.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}
function upstream(host: string, opts: https.RequestOptions, cb: (r: http.IncomingMessage) => void): http.ClientRequest {
  return https.request({ ...opts, host, port: 443, defaultPort: 443, servername: host,
    createConnection: ((_o: unknown, done: (e: Error | null, s?: tls.TLSSocket) => void) => { viaGate(host).then((s) => done(null, s), (e) => done(e)); return undefined; }) as never,
  }, cb);
}
function call(host: string, method: string, path: string, headers: http.OutgoingHttpHeaders, body?: Buffer): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const r = upstream(host, { method, path, headers: body ? { ...headers, 'content-length': body.length } : headers }, (m) => {
      const chunks: Buffer[] = []; m.on('data', (c) => chunks.push(c)); m.on('end', () => resolve({ status: m.statusCode ?? 0, headers: m.headers, body: Buffer.concat(chunks) }));
    });
    r.on('error', reject);
    r.end(body);
  });
}

let cached: { token: string; until: number } | undefined;
async function accessToken(): Promise<string> {
  if (cached && Date.now() < cached.until) return cached.token;
  const form = Buffer.from(new URLSearchParams({ client_id: secrets.client_id, client_secret: secrets.client_secret, refresh_token: secrets.refresh_token, grant_type: 'refresh_token' }).toString());
  const r = await call('oauth2.googleapis.com', 'POST', '/token', { 'content-type': 'application/x-www-form-urlencoded' }, form);
  if (r.status !== 200) {
    // invalid_grant is what an expired or revoked sign-in looks like (D1)
    let error = 'unreadable'; try { error = JSON.parse(r.body.toString()).error; } catch { /* keep */ }
    say({ token: 'refresh failed', status: r.status, error });
    throw new Error(`token refresh failed (${r.status} ${error})`);
  }
  const j = JSON.parse(r.body.toString()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
  say({ token: 'refreshed', expiresIn: j.expires_in });
  return cached.token;
}

const HOP = ['connection', 'proxy-connection', 'keep-alive', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host', 'authorization', 'x-forwarded-host', 'x-goog-api-key', 'content-length'];
function outHeaders(h: http.IncomingHttpHeaders): http.OutgoingHttpHeaders {
  const o: http.OutgoingHttpHeaders = { ...h };
  for (const k of HOP) delete o[k];
  return o;
}
const readBody = async (req: http.IncomingMessage, cap: number): Promise<Buffer | undefined> => {
  const chunks: Buffer[] = []; let n = 0;
  for await (const c of req) { n += (c as Buffer).length; if (n > cap) return undefined; chunks.push(c as Buffer); }
  return Buffer.concat(chunks);
};

// ---- held actions ----
interface Held { id: string; action: string; title: string; lines: string[]; at: number; method: string; host: string; path: string; headers: http.OutgoingHttpHeaders; body: Buffer; state: 'waiting' | 'done' | 'denied' | 'expired' | 'failed'; result?: string }
const held = new Map<string, Held>();
setInterval(() => {
  const now = Date.now();
  for (const h of held.values()) {
    if (h.state === 'waiting' && now - h.at > holdMs) { h.state = 'expired'; h.body = Buffer.alloc(0); say({ held: h.id, state: 'expired' }); }
    if (h.state !== 'waiting' && now - h.at > 24 * 3600_000) held.delete(h.id);
  }
}, 30_000).unref();

function googleError(res: http.ServerResponse, code: number, message: string) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
    .end(JSON.stringify({ error: { code, message, status: code === 403 ? 'PERMISSION_DENIED' : 'FAILED_PRECONDITION', errors: [{ message, domain: 'local-ai-relay', reason: 'userApprovalRequired' }] } }));
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse, host: string) {
  const method = (req.method ?? 'GET').toUpperCase();
  const path = req.url ?? '/';
  const short = path.split('?')[0];
  // workspace-mcp holds a placeholder sign-in; its refreshes are answered here and never reach Google
  if (host === 'oauth2.googleapis.com' && short === '/token') {
    await readBody(req, 1 << 16);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ access_token: 'relay-placeholder', expires_in: 3599, token_type: 'Bearer' }));
    return;
  }
  let v = classify(method, host, path);
  if (v.kind === 'deny') { say({ method, host, ok: false, why: v.why }); googleError(res, 403, `relay: ${v.why}`); return; }
  let body: Buffer | undefined;
  if (v.kind !== 'allow') {
    body = await readBody(req, 40 << 20);
    if (!body) { googleError(res, 413, 'relay: request too large to check'); return; }
    v = settle(v, body);
  }
  if (v.kind === 'hold') {
    const id = crypto.randomBytes(16).toString('base64url');
    const h: Held = { id, action: v.action, title: title(v.action), lines: describe(v.action, method, path, body!, host), at: Date.now(), method, host, path, headers: outHeaders(req.headers), body: body!, state: 'waiting' };
    held.set(id, h);
    say({ method, host, path: short, held: id, action: v.action });
    googleError(res, 403, `NOT DONE YET: "${h.title}" needs the user's approval. Tell the user to open ${approvalsUrl} and approve it there; it runs as soon as they do (within ${Math.round(holdMs / 60000)} minutes). Do not try again or another way.`);
    return;
  }
  let token: string;
  try { token = await accessToken(); } catch (e) { googleError(res, 502, `relay: ${(e as Error).message}`); return; }
  const headers = outHeaders(req.headers);
  headers.authorization = `Bearer ${token}`;
  if (body) body = batchWithToken(path, body, token);
  if (body) headers['content-length'] = body.length;
  else if (req.headers['content-length']) headers['content-length'] = req.headers['content-length'];
  else if (req.headers['transfer-encoding']) headers['transfer-encoding'] = req.headers['transfer-encoding'];
  const up = upstream(host, { method, path, headers }, (r) => {
    say({ method, host, path: short, status: r.statusCode });
    const h = { ...r.headers }; delete h.connection; delete h['transfer-encoding'];
    res.writeHead(r.statusCode ?? 502, h);
    r.pipe(res);
  });
  up.on('error', (e) => { say({ method, host, path: short, error: e.message }); if (res.headersSent) res.destroy(); else googleError(res, 502, 'relay: Google unreachable'); });
  if (body) up.end(body); else req.pipe(up);
}

// ---- proxy listener (sandbox side) ----
const inner = http.createServer((req, res) => {
  const host = (req.socket as tls.TLSSocket & { googleHost?: string }).googleHost ?? '';
  handle(req, res, host).catch((e) => { say({ error: (e as Error).message }); if (!res.headersSent) googleError(res, 500, 'relay: internal error'); });
});
// workspace-mcp keeps its TLS connections to "Google" open between tool calls, which are minutes apart while the model
// thinks; Node's 5 s default closed them under it (TASK-045: SSLEOFError on the next call)
inner.keepAliveTimeout = 15 * 60_000;
const proxy = http.createServer({ requestTimeout: 0, headersTimeout: 60_000 }, (req, res) => {
  const host = String(req.headers['x-forwarded-host'] ?? '').toLowerCase();   // gog's relay mode
  handle(req, res, host).catch((e) => { say({ error: (e as Error).message }); if (!res.headersSent) googleError(res, 500, 'relay: internal error'); });
});
proxy.on('connect', (req: http.IncomingMessage, sock: net.Socket, head: Buffer) => {
  sock.on('error', () => {});
  const m = /^([a-z0-9.-]+):(\d+)$/i.exec(req.url ?? '');
  const host = m?.[1].toLowerCase() ?? '';
  if (!m || m[2] !== '443' || classify('GET', host, '/').kind === 'deny') {
    say({ via: 'connect', host: req.url, ok: false });
    sock.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n');
    return;
  }
  sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  if (head.length) sock.unshift(head);
  const t = new tls.TLSSocket(sock, { isServer: true, secureContext: tlsCtx, ALPNProtocols: ['http/1.1'] }) as tls.TLSSocket & { googleHost?: string };
  t.googleHost = host;
  t.on('error', () => t.destroy());
  inner.emit('connection', t);
});
proxy.listen(port, () => say({ proxy: port }));

// ---- approvals listener (user side) ----
const pageToken = crypto.randomBytes(16).toString('base64url');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const STATE: Record<Held['state'], string> = { waiting: 'In attesa', done: 'Fatto', denied: 'Rifiutato', expired: 'Scaduto', failed: 'Non riuscito' };
function page(): string {
  const items = [...held.values()].sort((a, b) => b.at - a.at);
  const waiting = items.filter((h) => h.state === 'waiting');
  const card = (h: Held) => `<section class="${h.state}"><h2>${esc(h.title)}</h2><p class="when">${new Date(h.at).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} · ${STATE[h.state]}${h.result ? ' · ' + esc(h.result) : ''}</p>
<ul>${h.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${h.state === 'waiting' ? `<form method="post"><input type="hidden" name="t" value="${pageToken}"><button formaction="approve/${h.id}" class="ok">Approva</button> <button formaction="deny/${h.id}">Rifiuta</button></form>` : ''}</section>`;
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Approvazioni</title>
${waiting.length ? '<meta http-equiv="refresh" content="20">' : '<meta http-equiv="refresh" content="10">'}
<style>:root{color-scheme:light dark;--bg:#fff;--fg:#1f2328;--mut:#59636e;--line:#d1d9e0;--ok:#1a7f37}@media (prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--mut:#9198a1;--line:#3d444d;--ok:#3fb950}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}main{max-width:40rem;margin:0 auto;padding:1.5rem 16px}h1{font-size:1.5rem}
section{border:1px solid var(--line);border-radius:8px;padding:1rem;margin:1rem 0}section:not(.waiting){opacity:.6}h2{font-size:1.1rem;margin:0}.when{color:var(--mut);font-size:.9rem;margin:.25rem 0}
ul{padding-left:1.1rem;word-break:break-word}button{font:inherit;padding:.5rem 1.2rem;border-radius:6px;border:1px solid var(--line);background:none;color:inherit;cursor:pointer}.ok{background:var(--ok);border-color:var(--ok);color:#fff}</style></head>
<body><main><h1>Azioni da approvare</h1><p class="when">L'assistente ha chiesto di fare queste azioni. Qui vedi cosa farebbe davvero: approva solo quello che riconosci.</p>
${waiting.length ? '' : '<p>Niente in attesa.</p>'}${items.map(card).join('')}</main></body></html>`;
}
function bindAddress(): string {
  for (const list of Object.values(os.networkInterfaces())) for (const a of list ?? []) {
    if (a.family === 'IPv4' && !a.internal && !fromSandbox(a.address)) return a.address;
  }
  throw new Error('no address away from the sandbox network');
}
const approvals = http.createServer(async (req, res) => {
  const deny = (code: number, why: string) => { say({ approvals: req.method, path: req.url, refused: why }); res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }).end(why); };
  if (fromSandbox(req.socket.remoteAddress)) { deny(403, 'not from the sandbox'); return; }
  const login = String(req.headers['tailscale-user-login'] ?? '').toLowerCase();
  if (login && logins.size && !logins.has(login)) { deny(403, 'this login may not approve'); return; }
  const url = new URL(req.url ?? '/', 'http://x');
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" }).end(page());
    return;
  }
  const m = /^\/(approve|deny)\/([A-Za-z0-9_-]{22})$/.exec(url.pathname);
  if (req.method !== 'POST' || !m) { deny(404, 'not found'); return; }
  const origin = String(req.headers.origin ?? '').replace(/\/$/, '');
  if (!origin || !origins.has(origin)) { deny(403, `origin not allowed: ${origin || 'none'}`); return; }
  const form = new URLSearchParams(((await readBody(req, 4096)) ?? Buffer.alloc(0)).toString());
  if (form.get('t') !== pageToken) { deny(403, 'stale page: reload it'); return; }
  const h = held.get(m[2]);
  if (!h || h.state !== 'waiting') { res.writeHead(303, { location: '/' }).end(); return; }
  if (m[1] === 'deny') {
    h.state = 'denied'; h.body = Buffer.alloc(0);
    say({ held: h.id, state: 'denied', by: login || 'pc' });
  } else {
    h.state = 'done';   // taken before the call, so a double click cannot run it twice
    try {
      const token = await accessToken();
      const body = batchWithToken(h.path, h.body, token);
      const headers = { ...h.headers, authorization: `Bearer ${token}`, 'content-length': body.length };
      const r = await call(h.host, h.method, h.path, headers, body);
      h.state = r.status < 300 ? 'done' : 'failed';
      h.result = r.status < 300 ? `Google: ${r.status}` : `Google: ${r.status} ${r.body.toString().slice(0, 200)}`;
    } catch (e) { h.state = 'failed'; h.result = (e as Error).message; }
    h.body = Buffer.alloc(0);
    say({ held: h.id, state: h.state, by: login || 'pc', result: h.result?.slice(0, 60) });
  }
  res.writeHead(303, { location: '/' }).end();
});
const bind = bindAddress();
approvals.listen(approvalsPort, bind, () => say({ approvals: `${bind}:${approvalsPort}`, url: approvalsUrl }));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));
